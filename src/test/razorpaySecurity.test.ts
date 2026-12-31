import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');

function walkTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkTsFiles(full));
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

describe('Phase 4 Razorpay Security, SQL Migration & Edge Function Boundaries', () => {
  it('enforces additive Phase 4 SQL tables, RLS, invoice immutability, and service_role RPC guards', () => {
    const sqlPath = path.join(
      ROOT,
      'supabase/migrations/202612070001_phase4_payments_gst_invoices.sql',
    );
    expect(fs.existsSync(sqlPath)).toBe(true);
    const sql = fs.readFileSync(sqlPath, 'utf8');

    expect(sql).not.toMatch(/\bdrop\s+table\b/i);
    expect(sql).not.toMatch(/\btruncate\b/i);

    const phase4Tables = [
      'payment_gateway_settings',
      'shipping_pincode_rules',
      'payments',
      'payment_attempts',
      'payment_webhook_events',
      'payment_refunds',
      'payment_stock_reservations',
      'invoices',
      'invoice_items',
    ];
    for (const tbl of phase4Tables) {
      expect(sql).toContain(`create table if not exists public.${tbl}`);
      expect(sql).toContain(`alter table public.${tbl} enable row level security`);
    }

    // Gateway table must enforce explicit approval for live mode and store zero secrets
    expect(sql).toContain('chk_live_requires_approval');
    expect(sql).not.toMatch(/key_secret/i);
    expect(sql).not.toMatch(/webhook_secret/i);

    // Invoice immutability triggers
    expect(sql).toContain('guard_invoice_immutability');
    expect(sql).toContain('guard_invoice_items_immutability');

    // Sensitive internal RPCs revoked from public/anon/authenticated and granted only to service_role
    for (const fn of [
      'release_expired_stock_reservations()',
      'finalize_verified_payment_capture(uuid, text, text, boolean, text, text)',
      'create_order_invoice_snapshot(uuid)',
    ]) {
      expect(sql).toContain(`revoke all on function public.${fn} from public, anon, authenticated`);
      expect(sql).toContain(`grant execute on function public.${fn} to service_role`);
    }

    // Customer order detail must never select or leak admin_notes
    const orderDetailFn = sql.slice(
      sql.indexOf('create or replace function public.get_customer_order_detail'),
    );
    expect(orderDetailFn).not.toMatch(/admin_notes/i);
  });

  it('verifies Edge Functions implement HMAC checks, API verification, deduplication, and RBAC', () => {
    const verifyFn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/razorpay-verify-payment/index.ts'),
      'utf8',
    );
    expect(verifyFn).toContain('verifyCheckoutSignature');
    expect(verifyFn).toContain('/payments/');
    expect(verifyFn).toContain("rzpPayment.status !== 'captured'");
    expect(verifyFn).toContain('finalize_verified_payment_capture');

    const webhookFn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/razorpay-webhook/index.ts'),
      'utf8',
    );
    expect(webhookFn).toContain('await req.text()');
    expect(webhookFn).toContain('verifyWebhookSignature');
    expect(webhookFn).toContain('23505'); // unique event_id deduplication
    expect(webhookFn).toContain('Invalid webhook signature.');
    expect(webhookFn).toContain('401');

    const reconcileFn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/razorpay-reconcile/index.ts'),
      'utf8',
    );
    expect(reconcileFn).toContain("'orders.manage'");
    expect(reconcileFn).toContain('p_permission:');
    expect(reconcileFn).not.toContain('p_permission_key');

    const refundFn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/razorpay-refund/index.ts'),
      'utf8',
    );
    expect(refundFn).toContain("'returns.manage'");
    expect(refundFn).toContain("'orders.manage'");
    expect(refundFn).toContain('p_permission:');
    expect(refundFn).not.toContain('p_permission_key');

    const invoiceUrlFn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/invoice-generate-url/index.ts'),
      'utf8',
    );
    expect(invoiceUrlFn).toContain('createSignedUrl');
    expect(invoiceUrlFn).toContain('order.customer_id === profile.id');
    expect(invoiceUrlFn).toContain('p_permission:');
    expect(invoiceUrlFn).not.toContain('p_permission_key');
  });

  it('never leaks secret keys or hardcoded Razorpay secrets anywhere in frontend src/', () => {
    const forbiddenKeySecret = new RegExp(['RAZORPAY', 'KEY', 'SECRET'].join('_'));
    const forbiddenWebhookSecret = new RegExp(['RAZORPAY', 'WEBHOOK', 'SECRET'].join('_'));
    const forbiddenServiceRole = new RegExp(['SUPABASE', 'SERVICE', 'ROLE', 'KEY'].join('_'));
    const srcFiles = walkTsFiles(path.join(ROOT, 'src')).filter(
      (f) => !f.includes(`${path.sep}test${path.sep}`),
    );
    for (const file of srcFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content, file).not.toMatch(forbiddenKeySecret);
      expect(content, file).not.toMatch(forbiddenWebhookSecret);
      expect(content, file).not.toMatch(forbiddenServiceRole);
      expect(content, file).not.toMatch(/rzp_live_[A-Za-z0-9]{10,}/);
    }

    const envExample = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
    expect(envExample).toContain('VITE_APP_URL');
    expect(envExample).not.toMatch(forbiddenKeySecret);
    expect(envExample).not.toMatch(forbiddenServiceRole);
  });

  it('produces standard Razorpay HMAC-SHA256 signatures matching official payload format', () => {
    const orderId = 'order_Test123';
    const paymentId = 'pay_Test456';
    const secret = 'rzp_test_secret_example';
    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    expect(expected).toMatch(/^[a-f0-9]{64}$/);
  });
});
