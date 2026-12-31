import { paiseToInr, type GstSupplyType, type TaxPricingMode } from '@/lib/gstEngine';

export interface InvoiceDocumentLine {
  productName: string;
  variantLabel: string;
  sku: string;
  hsnSacCode: string;
  quantity: number;
  unitPricePaise: number;
  discountPaise: number;
  taxableValuePaise: number;
  gstRatePercent: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  lineTotalPaise: number;
}

export interface InvoiceDocumentData {
  invoiceNumber: string;
  invoiceDateIso: string;
  orderNumber: string;
  documentKind: 'tax_invoice' | 'bill_of_supply';
  gstRegistrationStatus: string;
  supplyType: GstSupplyType;
  taxPricingMode: TaxPricingMode;
  seller: {
    brandName: string;
    legalEntityName: string;
    gstin: string;
    registeredAddress: string;
    registeredState: string;
    supportEmail: string;
    supportPhone: string;
  };
  buyer: {
    name: string;
    email: string;
    phone: string;
    addressLine1: string;
    addressLine2: string;
    city: string;
    state: string;
    postalCode: string;
  };
  payment: {
    method: string;
    status: string;
    razorpayPaymentId?: string | null;
  };
  lines: InvoiceDocumentLine[];
  totals: {
    subtotalPaise: number;
    discountPaise: number;
    shippingPaise: number;
    taxablePaise: number;
    cgstPaise: number;
    sgstPaise: number;
    igstPaise: number;
    totalTaxPaise: number;
    grandTotalPaise: number;
  };
  footerNote: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInrFromPaise(paise: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(paiseToInr(paise));
}

function formatIstDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Kolkata',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/**
 * Builds a clean, print-ready ANEXIA HTML invoice suitable for browser print-to-PDF
 * and storage in private Supabase Storage (`admin-private`). All user strings are escaped.
 */
export function renderInvoiceHtmlDocument(doc: InvoiceDocumentData): string {
  const heading =
    doc.documentKind === 'tax_invoice' ? 'TAX INVOICE' : 'ORDER RECEIPT / BILL OF SUPPLY';
  const gstLabel = doc.seller.gstin.trim()
    ? `GSTIN: ${escapeHtml(doc.seller.gstin)}`
    : `GST Status: ${escapeHtml(doc.gstRegistrationStatus)}`;

  const rowsHtml = doc.lines
    .map(
      (line) => `
      <tr>
        <td>
          <strong>${escapeHtml(line.productName)}</strong><br/>
          <span class="muted">${escapeHtml(line.variantLabel)} · SKU: ${escapeHtml(line.sku)}</span>
        </td>
        <td>${escapeHtml(line.hsnSacCode || '—')}</td>
        <td class="num">${line.quantity}</td>
        <td class="num">${formatInrFromPaise(line.taxableValuePaise)}</td>
        <td class="num">${line.gstRatePercent}%</td>
        <td class="num">${formatInrFromPaise(line.cgstPaise)}</td>
        <td class="num">${formatInrFromPaise(line.sgstPaise)}</td>
        <td class="num">${formatInrFromPaise(line.igstPaise)}</td>
        <td class="num"><strong>${formatInrFromPaise(line.lineTotalPaise)}</strong></td>
      </tr>`,
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(doc.invoiceNumber)} — ${escapeHtml(doc.seller.brandName)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #1A1617; margin: 0; padding: 32px; background: #FFFFFF; font-size: 12px; line-height: 1.5; }
    .sheet { max-width: 840px; margin: 0 auto; border: 1px solid #E5D6D2; padding: 28px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #3D1C24; padding-bottom: 16px; }
    .brand { font-size: 26px; letter-spacing: 0.18em; color: #3D1C24; font-weight: 700; margin: 0; }
    .doc-title { font-size: 16px; font-weight: 700; color: #3D1C24; text-align: right; margin: 0; }
    .muted { color: #6B5C60; font-size: 11px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin: 18px 0; }
    .box { border: 1px solid #EDE3DF; background: #FBF9F7; padding: 12px; }
    .box h3 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #3D1C24; }
    table { width: 100%; border-collapse: collapse; margin-top: 14px; }
    th { background: #3D1C24; color: #FFFFFF; text-align: left; padding: 8px 6px; font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; }
    td { border-bottom: 1px solid #EDE3DF; padding: 8px 6px; vertical-align: top; }
    .num { text-align: right; white-space: nowrap; }
    .totals { margin-top: 18px; margin-left: auto; width: 320px; }
    .totals div { display: flex; justify-content: space-between; padding: 4px 0; }
    .totals .grand { border-top: 2px solid #3D1C24; margin-top: 6px; padding-top: 8px; font-size: 14px; font-weight: 700; color: #3D1C24; }
    .footer { margin-top: 28px; border-top: 1px solid #EDE3DF; padding-top: 12px; font-size: 11px; color: #6B5C60; }
    @media print { body { padding: 0; } .sheet { border: none; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <h1 class="brand">${escapeHtml(doc.seller.brandName)}</h1>
        <p class="muted">${escapeHtml(doc.seller.legalEntityName)}<br/>
        ${escapeHtml(doc.seller.registeredAddress || 'Address configured in Admin Settings')}<br/>
        State: ${escapeHtml(doc.seller.registeredState || 'Not Configured')} · ${gstLabel}<br/>
        Support: ${escapeHtml(doc.seller.supportEmail)} ${doc.seller.supportPhone ? `· ${escapeHtml(doc.seller.supportPhone)}` : ''}</p>
      </div>
      <div>
        <p class="doc-title">${heading}</p>
        <p class="muted" style="text-align:right;">
          Invoice #: <strong>${escapeHtml(doc.invoiceNumber)}</strong><br/>
          Invoice Date: ${escapeHtml(formatIstDate(doc.invoiceDateIso))}<br/>
          Order #: <strong>${escapeHtml(doc.orderNumber)}</strong><br/>
          Place of Supply: ${escapeHtml(doc.buyer.state || '—')} (${escapeHtml(doc.supplyType)})<br/>
          Pricing Mode: ${escapeHtml(doc.taxPricingMode)}
        </p>
      </div>
    </div>

    <div class="grid">
      <div class="box">
        <h3>Bill To / Ship To</h3>
        <strong>${escapeHtml(doc.buyer.name)}</strong><br/>
        ${escapeHtml(doc.buyer.addressLine1)}${doc.buyer.addressLine2 ? `, ${escapeHtml(doc.buyer.addressLine2)}` : ''}<br/>
        ${escapeHtml(doc.buyer.city)}, ${escapeHtml(doc.buyer.state)} — ${escapeHtml(doc.buyer.postalCode)}<br/>
        Phone: ${escapeHtml(doc.buyer.phone)} · Email: ${escapeHtml(doc.buyer.email)}
      </div>
      <div class="box">
        <h3>Payment Verification</h3>
        Method: <strong>${escapeHtml(doc.payment.method.toUpperCase())}</strong><br/>
        Payment Status: <strong>${escapeHtml(doc.payment.status.toUpperCase())}</strong><br/>
        ${doc.payment.razorpayPaymentId ? `Transaction Ref: <code>${escapeHtml(doc.payment.razorpayPaymentId)}</code><br/>` : ''}
        Currency: INR
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Item Description</th>
          <th>HSN/SAC</th>
          <th class="num">Qty</th>
          <th class="num">Taxable</th>
          <th class="num">GST %</th>
          <th class="num">CGST</th>
          <th class="num">SGST</th>
          <th class="num">IGST</th>
          <th class="num">Total</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="totals">
      <div><span>Merchandise Subtotal</span><span>${formatInrFromPaise(doc.totals.subtotalPaise)}</span></div>
      ${doc.totals.discountPaise > 0 ? `<div><span>Discount</span><span>-${formatInrFromPaise(doc.totals.discountPaise)}</span></div>` : ''}
      <div><span>Shipping &amp; Handling</span><span>${formatInrFromPaise(doc.totals.shippingPaise)}</span></div>
      <div><span>Total Taxable Value</span><span>${formatInrFromPaise(doc.totals.taxablePaise)}</span></div>
      ${doc.totals.cgstPaise > 0 ? `<div><span>CGST</span><span>${formatInrFromPaise(doc.totals.cgstPaise)}</span></div>` : ''}
      ${doc.totals.sgstPaise > 0 ? `<div><span>SGST</span><span>${formatInrFromPaise(doc.totals.sgstPaise)}</span></div>` : ''}
      ${doc.totals.igstPaise > 0 ? `<div><span>IGST</span><span>${formatInrFromPaise(doc.totals.igstPaise)}</span></div>` : ''}
      <div class="grand"><span>Grand Total (INR)</span><span>${formatInrFromPaise(doc.totals.grandTotalPaise)}</span></div>
    </div>

    <div class="footer">
      <p>${escapeHtml(doc.footerNote || 'Thank you for choosing ANEXIA. This is a system-generated invoice snapshot.')}</p>
    </div>
  </div>
</body>
</html>`;
}
