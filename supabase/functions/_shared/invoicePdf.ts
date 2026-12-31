import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

function toAsciiSafe(raw: string): string {
  return raw
    .replace(/₹/g, 'INR ')
    .replace(/[—–]/g, '-')
    .replace(/[^\x20-\x7E]/g, '?');
}

function escapePdfString(raw: string): string {
  return toAsciiSafe(raw)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function formatInrPaiseAscii(paise: number): string {
  const amount = (Number(paise || 0) / 100).toFixed(2);
  return `INR ${amount}`;
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

/**
 * Generates a compliant, dependency-free PDF 1.4 binary document for private storage
 * inside the `admin-private` bucket (`application/pdf`).
 */
export function buildInvoicePdfBytes(params: {
  invoice: Record<string, unknown>;
  items: Array<Record<string, unknown>>;
  orderNumber: string;
  paymentMethod: string;
  razorpayPaymentId?: string | null;
}): Uint8Array {
  const inv = params.invoice;
  const seller = (inv.seller_snapshot ?? {}) as Record<string, string>;
  const buyer = (inv.buyer_snapshot ?? {}) as Record<string, string>;
  const docTitle =
    inv.document_kind === 'tax_invoice' ? 'TAX INVOICE' : 'ORDER RECEIPT / BILL OF SUPPLY';

  const lines: Array<{ text: string; bold?: boolean; size?: number }> = [];
  lines.push({ text: `${seller.brandName || 'ANEXIA'} — ${docTitle}`, bold: true, size: 14 });
  lines.push({ text: `Invoice No: ${inv.invoice_number}   |   Order No: ${params.orderNumber}`, bold: true });
  lines.push({ text: `Issued At: ${String(inv.issued_at || '')}   |   Supply: ${inv.supply_type} (${inv.tax_pricing_mode})` });
  lines.push({ text: '--------------------------------------------------------------------------------' });
  lines.push({ text: `Seller: ${seller.legalEntityName || 'ANEXIA'}`, bold: true });
  lines.push({
    text: `GSTIN: ${seller.gstin || 'Not Registered / ' + String(inv.gst_registration_status || 'pending')}`,
  });
  for (const addrLine of wrapText(`Registered Address: ${seller.registeredAddress || '-'} (${seller.registeredState || '-'})`, 82)) {
    lines.push({ text: addrLine });
  }
  lines.push({ text: `Support: ${seller.supportEmail || '-'}  ${seller.supportPhone || ''}` });
  lines.push({ text: '' });
  lines.push({ text: `Bill To / Ship To: ${buyer.name || '-'}`, bold: true });
  lines.push({ text: `Address: ${buyer.line1 || ''} ${buyer.line2 || ''}` });
  lines.push({ text: `Location: ${buyer.city || ''}, ${buyer.state || ''} - ${buyer.postalCode || ''}` });
  lines.push({ text: `Contact: ${buyer.phone || ''} | ${buyer.email || ''}` });
  lines.push({
    text: `Payment: ${params.paymentMethod.toUpperCase()}${params.razorpayPaymentId ? ` (Ref: ${params.razorpayPaymentId})` : ''}`,
  });
  lines.push({ text: '--------------------------------------------------------------------------------' });
  lines.push({ text: 'QTY | SKU / HSN | ITEM | TAXABLE | GST | LINE TOTAL', bold: true });

  for (const item of params.items) {
    const header = `${item.quantity}x | ${item.sku} (HSN:${item.hsn_sac_code || '-'}) | ${item.product_name} (${item.variant_label})`;
    for (const wrapped of wrapText(header, 84)) {
      lines.push({ text: wrapped });
    }
    const taxDesc =
      Number(item.igst_paise || 0) > 0
        ? `IGST ${formatInrPaiseAscii(Number(item.igst_paise))}`
        : `CGST ${formatInrPaiseAscii(Number(item.cgst_paise))} + SGST ${formatInrPaiseAscii(Number(item.sgst_paise))}`;
    lines.push({
      text: `    Taxable: ${formatInrPaiseAscii(Number(item.taxable_value_paise))} | Rate: ${item.gst_rate_percent}% | ${taxDesc} | Total: ${formatInrPaiseAscii(Number(item.line_total_paise))}`,
    });
  }

  lines.push({ text: '--------------------------------------------------------------------------------' });
  lines.push({ text: `Merchandise Subtotal : ${formatInrPaiseAscii(Number(inv.subtotal_paise))}` });
  if (Number(inv.discount_paise || 0) > 0) {
    lines.push({ text: `Discount Applied     : -${formatInrPaiseAscii(Number(inv.discount_paise))}` });
  }
  lines.push({ text: `Shipping & Handling  : ${formatInrPaiseAscii(Number(inv.shipping_paise))}` });
  lines.push({ text: `Total Taxable Value  : ${formatInrPaiseAscii(Number(inv.taxable_paise))}` });
  lines.push({ text: `CGST Total           : ${formatInrPaiseAscii(Number(inv.cgst_paise))}` });
  lines.push({ text: `SGST Total           : ${formatInrPaiseAscii(Number(inv.sgst_paise))}` });
  lines.push({ text: `IGST Total           : ${formatInrPaiseAscii(Number(inv.igst_paise))}` });
  lines.push({ text: `Grand Total (INR)    : ${formatInrPaiseAscii(Number(inv.grand_total_paise))}`, bold: true, size: 11 });
  lines.push({ text: '' });
  for (const foot of wrapText(seller.footerNote || 'Thank you for shopping with ANEXIA.', 84)) {
    lines.push({ text: foot });
  }

  // Split into A4 pages cleanly (~50 lines per page)
  const pageChunks: Array<typeof lines> = [];
  for (let i = 0; i < lines.length; i += 48) {
    pageChunks.push(lines.slice(i, i + 48));
  }

  const objects: string[] = [];
  const pageObjectIds: number[] = [];
  // 1: Catalog, 2: Pages, 3: F1 Regular, 4: F2 Bold
  objects.push('1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj');
  objects.push(''); // placeholder for Pages object 2
  objects.push('3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj');
  objects.push('4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj');

  let nextObjId = 5;
  for (const chunk of pageChunks) {
    const contentLines: string[] = ['BT'];
    let y = 790;
    for (const row of chunk) {
      const font = row.bold ? 'F2' : 'F1';
      const size = row.size ?? 9;
      contentLines.push(`/${font} ${size} Tf`);
      contentLines.push(`1 0 0 1 40 ${y} Tm`);
      contentLines.push(`(${escapePdfString(row.text)}) Tj`);
      y -= size + 5;
    }
    contentLines.push('ET');
    const streamStr = contentLines.join('\n');
    const contentId = nextObjId;
    nextObjId += 1;
    const pageId = nextObjId;
    nextObjId += 1;

    objects.push(`${contentId} 0 obj << /Length ${streamStr.length} >>\nstream\n${streamStr}\nendstream\nendobj`);
    objects.push(
      `${pageId} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >> endobj`,
    );
    pageObjectIds.push(pageId);
  }

  objects[1] = `2 0 obj << /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjectIds.length} >> endobj`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += `${obj}\n`;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

export async function ensureInvoicePdfStored(
  serviceClient: ReturnType<typeof createClient>,
  orderId: string,
): Promise<{ invoiceId: string; invoiceNumber: string; storageBucket: string; storagePath: string }> {
  const { data: invoice, error: invErr } = await serviceClient
    .from('invoices')
    .select('*')
    .eq('order_id', orderId)
    .single();
  if (invErr || !invoice) {
    throw new Error('Invoice snapshot not found for this order.');
  }

  const storageBucket = invoice.pdf_storage_bucket || 'admin-private';
  let storagePath = invoice.pdf_storage_path || '';

  if (!storagePath) {
    const { data: items } = await serviceClient
      .from('invoice_items')
      .select('*')
      .eq('invoice_id', invoice.id)
      .order('id');

    const { data: order } = await serviceClient
      .from('orders')
      .select('order_number, payment_method, razorpay_payment_id')
      .eq('id', orderId)
      .single();

    const pdfBytes = buildInvoicePdfBytes({
      invoice,
      items: items ?? [],
      orderNumber: order?.order_number ?? orderId,
      paymentMethod: order?.payment_method ?? 'razorpay',
      razorpayPaymentId: order?.razorpay_payment_id ?? null,
    });

    const cleanFile = `${String(invoice.invoice_number).replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`;
    storagePath = `invoices/${cleanFile}`;

    const { error: uploadErr } = await serviceClient.storage
      .from(storageBucket)
      .upload(storagePath, pdfBytes, {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (uploadErr) {
      throw new Error(`Failed to store invoice PDF: ${uploadErr.message}`);
    }

    await serviceClient
      .from('invoices')
      .update({ pdf_storage_bucket: storageBucket, pdf_storage_path: storagePath })
      .eq('id', invoice.id);
  }

  return {
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoice_number,
    storageBucket,
    storagePath,
  };
}
