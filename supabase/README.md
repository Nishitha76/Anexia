# Supabase Directory

- `migrations/`: Versioned SQL migrations only (`202612040001_phase2_storefront.sql`, `202612040002_phase3_staff_system.sql`, `202612070000_phase4_enum_values.sql`, `202612070001_phase4_payments_gst_invoices.sql`). Run `202612070000` before `202612070001` per [PHASE4_DATABASE_GUIDE.md](./PHASE4_DATABASE_GUIDE.md).
- `functions/`: Trusted server-side Edge Functions (`admin-invite-staff`, `razorpay-create-order`, `razorpay-verify-payment`, `razorpay-webhook`, `razorpay-reconcile`, `razorpay-refund`, `invoice-generate-url`, plus `_shared/` helpers).
