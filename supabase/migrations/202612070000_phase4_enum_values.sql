-- ============================================================================
-- ANEXIA Phase 4 Part 1 — Safe Additive Enum Values (MUST run & commit first)
-- ============================================================================
-- PostgreSQL requires newly added enum labels (ERROR 55P04) to be committed in
-- a separate query/migration before tables or defaults reference them.
-- Run this short script in Supabase SQL Editor FIRST, wait for success, and
-- then run `202612070001_phase4_payments_gst_invoices.sql`.
-- ============================================================================

alter type public.payment_status add value if not exists 'created';
alter type public.payment_status add value if not exists 'authorized';
alter type public.payment_status add value if not exists 'captured';
alter type public.payment_status add value if not exists 'failed';
alter type public.payment_status add value if not exists 'cancelled';
alter type public.payment_status add value if not exists 'refund_pending';
alter type public.payment_status add value if not exists 'partially_refunded';
alter type public.payment_status add value if not exists 'refunded';
alter type public.payment_status add value if not exists 'cod_pending';
alter type public.payment_status add value if not exists 'cod_collected';

alter type public.order_status add value if not exists 'payment_failed';
alter type public.order_status add value if not exists 'partially_refunded';
