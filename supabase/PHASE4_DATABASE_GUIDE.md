# ANEXIA Phase 4 — Database, Edge Functions, Secrets & Production Setup Guide

> **Important:** All SQL migrations in this repository are versioned local artifacts. **Never assume a migration has been executed against hosted Supabase until you run it explicitly and verify the checks below.**

---

## 1. Run Phase 4 SQL Migrations (Two Separate Runs in Order)

> **Why two files?** PostgreSQL requires newly added enum values (`ERROR 55P04`) to be committed before tables/defaults reference them.

1. Open **Supabase Dashboard -> SQL Editor**.
2. **Run Part 1 first:** Paste and execute the complete contents of:
   - `supabase/migrations/202612070000_phase4_enum_values.sql`
   Wait for `Success`.
3. **Run Part 2 next (in a fresh query / after Part 1 commits):** Paste and execute the complete contents of:
   - `supabase/migrations/202612070001_phase4_payments_gst_invoices.sql`
4. Verify schema deployment using SQL Editor:

```sql
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_name in (
    'payment_gateway_settings',
    'shipping_pincode_rules',
    'payments',
    'payment_attempts',
    'payment_webhook_events',
    'payment_refunds',
    'payment_stock_reservations',
    'invoices',
    'invoice_items'
  )
order by table_name;
```

Confirm all **9 tables** return, and check:

```sql
select * from public.get_public_payment_config();
select pg_get_functiondef('public.finalize_verified_payment_capture(uuid,text,text,boolean,text,text)'::regprocedure) is not null as has_capture_rpc;
```

---

## 2. Configure Supabase Edge Function Secrets

Never store these values in `.env`, `VITE_*`, frontend source files, or SQL tables. Set them exclusively with the Supabase CLI or Dashboard -> Edge Functions -> Secrets:

```bash
supabase secrets set \
  RAZORPAY_KEY_ID="rzp_test_xxxxxxxxxxxxx" \
  RAZORPAY_KEY_SECRET="your_test_key_secret" \
  RAZORPAY_WEBHOOK_SECRET="your_webhook_signing_secret" \
  ALLOWED_APP_ORIGIN="https://your-production-domain.com"
```

*(Note: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically by Supabase Edge Functions runtime.)*

---

## 3. Deploy Phase 4 Edge Functions

Deploy all payment & invoice Edge Functions:

```bash
supabase functions deploy admin-invite-staff
supabase functions deploy razorpay-create-order
supabase functions deploy razorpay-verify-payment
supabase functions deploy razorpay-reconcile
supabase functions deploy razorpay-refund
supabase functions deploy invoice-generate-url
supabase functions deploy razorpay-webhook --no-verify-jwt
```

> **Security Note on `--no-verify-jwt`:** Only `razorpay-webhook` is deployed with `--no-verify-jwt` because Razorpay servers call it directly without a Supabase user JWT. Instead, `razorpay-webhook` cryptographically verifies the raw HTTP body HMAC-SHA256 against `X-Razorpay-Signature` using `RAZORPAY_WEBHOOK_SECRET` and deduplicates `X-Razorpay-Event-Id` via `payment_webhook_events.event_id`. Every other function verifies the Supabase user JWT (and role/ownership) before acting.

---

## 4. Configure Razorpay Dashboard (Test Mode First)

1. Copy your webhook URL:
   `https://<your-project-ref>.supabase.co/functions/v1/razorpay-webhook`
2. In **Razorpay Dashboard (Test Mode) -> Developers -> Webhooks -> Add New Webhook**:
   - **Webhook URL**: Paste the URL above.
   - **Secret**: Enter the exact value you configured in `RAZORPAY_WEBHOOK_SECRET`.
   - **Active Events**: Check:
     - `payment.captured`
     - `payment.failed`
     - `order.paid`
     - `refund.processed`
     - `refund.failed`
3. Sign in to `/admin/payments`, enter your non-secret **Razorpay Test Key ID** (`rzp_test_...`), verify `Gateway Mode = Test`, mark `Webhook Configured = true`, and save.

---

## 5. Production Deployment Checklist (Vercel + Supabase Auth)

1. **Vercel Environment Variables** (Production & Preview):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
   - `VITE_APP_NAME=ANEXIA`
   - `VITE_APP_ENV=production`
   - `VITE_APP_URL=https://your-production-domain.com`
2. **Supabase Authentication -> URL Configuration**:
   - **Site URL**: `https://your-production-domain.com`
   - **Redirect URLs**: Add `https://your-production-domain.com/**` (keep `http://localhost:5173/**` only if developing locally).
3. **Owner GST Verification Before Enabling GST Taxes**:
   - Visit `/admin/tax` and complete Legal Business Name, 15-character GSTIN, Registered State, Registered Business Address, `tax_pricing_mode` (`exclusive` or `inclusive`), HSN/SAC codes, and GST rates before changing `GST Registration Status` to `registered_regular`.
4. **Live Cutover Gate**:
   - Keep `gateway_mode = 'test'` until end-to-end Test Mode payment capture, webhook replay/dedup, invoice signed URL download, and test refund all verify cleanly on staging/production.
