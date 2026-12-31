-- ============================================================================
-- ANEXIA Phase 4 Part 2 — Razorpay Payments, India GST Engine,
-- Immutable Private Invoices, Pincode/Shipping Rules & Stock Reservations
-- ============================================================================
-- Prerequisite: Run `202612070000_phase4_enum_values.sql` FIRST so the new
-- payment_status and order_status enum values are committed before this runs.
-- ============================================================================

-- 1. PRIVATE INVOICE STORAGE MIME COMPATIBILITY
update storage.buckets
set allowed_mime_types = array['application/pdf', 'text/html', 'text/csv', 'image/png', 'image/jpeg']
where id = 'admin-private';

-- 3. ADDITIVE COLUMN EXTENSIONS ON EXISTING TABLES
alter table public.products
  add column if not exists hsn_sac_code text not null default '';

alter table public.invoice_settings
  add column if not exists registered_address text not null default '',
  add column if not exists tax_pricing_mode text not null default 'exclusive'
    check (tax_pricing_mode in ('exclusive', 'inclusive')),
  add column if not exists shipping_taxable boolean not null default false,
  add column if not exists shipping_gst_rate numeric(6,4) not null default 0
    check (shipping_gst_rate >= 0 and shipping_gst_rate <= 100),
  add column if not exists invoice_trigger text not null default 'payment_captured'
    check (invoice_trigger in ('payment_captured', 'order_confirmed'));

alter table public.orders
  add column if not exists payment_method text not null default 'razorpay'
    check (payment_method in ('razorpay', 'cod', 'manual', 'none')),
  add column if not exists gst_supply_type text not null default 'none'
    check (gst_supply_type in ('none', 'intrastate', 'interstate')),
  add column if not exists tax_pricing_mode_snapshot text not null default 'exclusive',
  add column if not exists subtotal_paise bigint not null default 0 check (subtotal_paise >= 0),
  add column if not exists discount_paise bigint not null default 0 check (discount_paise >= 0),
  add column if not exists shipping_paise bigint not null default 0 check (shipping_paise >= 0),
  add column if not exists tax_paise bigint not null default 0 check (tax_paise >= 0),
  add column if not exists total_paise bigint not null default 0 check (total_paise >= 0),
  add column if not exists razorpay_order_id text,
  add column if not exists razorpay_payment_id text,
  add column if not exists paid_at timestamptz,
  add column if not exists idempotency_key text;

create unique index if not exists idx_orders_customer_idempotency
  on public.orders (customer_id, idempotency_key)
  where idempotency_key is not null;

create index if not exists idx_orders_razorpay_order_id
  on public.orders (razorpay_order_id)
  where razorpay_order_id is not null;

alter table public.order_items
  add column if not exists hsn_sac_snapshot text not null default '',
  add column if not exists gst_rate_percent numeric(6,4) not null default 0,
  add column if not exists taxable_amount numeric(12,2) not null default 0,
  add column if not exists cgst_amount numeric(12,2) not null default 0,
  add column if not exists sgst_amount numeric(12,2) not null default 0,
  add column if not exists igst_amount numeric(12,2) not null default 0;

alter table public.return_requests
  add column if not exists razorpay_refund_id text,
  add column if not exists refunded_at timestamptz;

-- 4. PHASE 4 TABLES (NON-SECRET GATEWAY CONFIG, PAYMENTS, WEBHOOKS, REFUNDS, RESERVATIONS, INVOICES, PINCODES)
create table if not exists public.payment_gateway_settings (
  id integer primary key default 1 check (id = 1),
  provider text not null default 'razorpay' check (provider = 'razorpay'),
  gateway_enabled boolean not null default false,
  gateway_mode text not null default 'test' check (gateway_mode in ('test', 'live')),
  live_mode_approved boolean not null default false,
  razorpay_test_key_id text not null default '',
  razorpay_live_key_id text not null default '',
  currency char(3) not null default 'INR' check (currency = 'INR'),
  capture_mode text not null default 'automatic' check (capture_mode = 'automatic'),
  cod_enabled boolean not null default false,
  cod_min_order_inr numeric(12,2) not null default 0 check (cod_min_order_inr >= 0),
  cod_max_order_inr numeric(12,2) check (cod_max_order_inr is null or cod_max_order_inr >= 0),
  cod_fee_inr numeric(12,2) not null default 0 check (cod_fee_inr >= 0),
  reservation_ttl_minutes integer not null default 20 check (reservation_ttl_minutes between 5 and 120),
  webhook_configured boolean not null default false,
  updated_at timestamptz not null default timezone('utc', now()),
  constraint chk_live_requires_approval check (gateway_mode = 'test' or live_mode_approved = true)
);

insert into public.payment_gateway_settings (id)
values (1)
on conflict (id) do nothing;

create table if not exists public.shipping_pincode_rules (
  id uuid primary key default gen_random_uuid(),
  pincode_prefix text not null unique,
  zone_id uuid references public.shipping_zones(id) on delete set null,
  state text not null default '',
  is_serviceable boolean not null default true,
  cod_allowed boolean not null default false,
  estimated_days_min integer check (estimated_days_min is null or estimated_days_min >= 0),
  estimated_days_max integer check (estimated_days_max is null or estimated_days_max >= 0),
  shipping_override_inr numeric(12,2) check (shipping_override_inr is null or shipping_override_inr >= 0),
  notes text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete restrict,
  customer_id uuid references public.customer_profiles(id) on delete restrict,
  provider text not null default 'razorpay' check (provider in ('razorpay', 'cod', 'manual')),
  mode text not null default 'test' check (mode in ('test', 'live', 'cod')),
  status public.payment_status not null default 'pending',
  currency char(3) not null default 'INR',
  amount_paise bigint not null check (amount_paise >= 0),
  amount_inr numeric(12,2) not null check (amount_inr >= 0),
  razorpay_order_id text unique,
  razorpay_payment_id text unique,
  razorpay_signature_verified boolean not null default false,
  method_detail text not null default '',
  failure_code text not null default '',
  failure_description text not null default '',
  idempotency_key text unique,
  captured_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.payment_attempts (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete restrict,
  attempt_number integer not null default 1 check (attempt_number >= 1),
  razorpay_order_id text,
  razorpay_payment_id text,
  status public.payment_status not null default 'pending',
  amount_paise bigint not null check (amount_paise >= 0),
  error_code text not null default '',
  error_description text not null default '',
  raw_safe_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  event_id text not null unique,
  event_type text not null,
  razorpay_order_id text,
  razorpay_payment_id text,
  razorpay_refund_id text,
  signature_verified boolean not null default false,
  processing_status text not null default 'received'
    check (processing_status in ('received', 'processed', 'ignored', 'failed')),
  processing_note text not null default '',
  payload_json jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default timezone('utc', now()),
  processed_at timestamptz
);

create table if not exists public.payment_refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  payment_id uuid not null references public.payments(id) on delete restrict,
  return_request_id uuid references public.return_requests(id) on delete set null,
  mode text not null default 'test' check (mode in ('test', 'live')),
  razorpay_refund_id text unique,
  razorpay_payment_id text not null,
  amount_paise bigint not null check (amount_paise > 0),
  amount_inr numeric(12,2) not null check (amount_inr > 0),
  status text not null default 'pending' check (status in ('pending', 'processed', 'failed')),
  reason text not null default '',
  initiated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.payment_stock_reservations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  location_id uuid not null references public.inventory_locations(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  status text not null default 'active'
    check (status in ('active', 'committed', 'released', 'expired')),
  expires_at timestamptz not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (order_id, variant_id)
);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_number text not null unique,
  order_id uuid not null unique references public.orders(id) on delete restrict,
  customer_id uuid references public.customer_profiles(id) on delete restrict,
  document_kind text not null check (document_kind in ('tax_invoice', 'bill_of_supply')),
  gst_registration_status text not null,
  supply_type text not null check (supply_type in ('none', 'intrastate', 'interstate')),
  tax_pricing_mode text not null check (tax_pricing_mode in ('exclusive', 'inclusive')),
  seller_snapshot jsonb not null,
  buyer_snapshot jsonb not null,
  subtotal_paise bigint not null check (subtotal_paise >= 0),
  discount_paise bigint not null default 0 check (discount_paise >= 0),
  shipping_paise bigint not null default 0 check (shipping_paise >= 0),
  taxable_paise bigint not null check (taxable_paise >= 0),
  cgst_paise bigint not null default 0 check (cgst_paise >= 0),
  sgst_paise bigint not null default 0 check (sgst_paise >= 0),
  igst_paise bigint not null default 0 check (igst_paise >= 0),
  total_tax_paise bigint not null default 0 check (total_tax_paise >= 0),
  grand_total_paise bigint not null check (grand_total_paise >= 0),
  pdf_storage_bucket text not null default 'admin-private',
  pdf_storage_path text not null default '',
  issued_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete restrict,
  order_item_id uuid references public.order_items(id) on delete set null,
  product_name text not null,
  variant_label text not null,
  sku text not null,
  hsn_sac_code text not null default '',
  quantity integer not null check (quantity > 0),
  unit_price_paise bigint not null check (unit_price_paise >= 0),
  discount_paise bigint not null default 0 check (discount_paise >= 0),
  taxable_value_paise bigint not null check (taxable_value_paise >= 0),
  gst_rate_percent numeric(6,4) not null default 0,
  cgst_paise bigint not null default 0 check (cgst_paise >= 0),
  sgst_paise bigint not null default 0 check (sgst_paise >= 0),
  igst_paise bigint not null default 0 check (igst_paise >= 0),
  line_total_paise bigint not null check (line_total_paise >= 0)
);

-- 5. INVOICE IMMUTABILITY GUARD
create or replace function public.guard_invoice_immutability()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Invoices are immutable and cannot be deleted.';
  end if;

  if tg_op = 'UPDATE' then
    if old.invoice_number <> new.invoice_number
      or old.order_id <> new.order_id
      or old.grand_total_paise <> new.grand_total_paise
      or old.total_tax_paise <> new.total_tax_paise
      or old.seller_snapshot::text <> new.seller_snapshot::text
      or old.buyer_snapshot::text <> new.buyer_snapshot::text
    then
      raise exception 'Invoice financial fields and snapshots are immutable.';
    end if;
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_invoices_immutable on public.invoices;
create trigger trg_invoices_immutable
  before update or delete on public.invoices
  for each row execute function public.guard_invoice_immutability();

create or replace function public.guard_invoice_items_immutability()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Invoice line items are immutable once created.';
end;
$$;

drop trigger if exists trg_invoice_items_immutable on public.invoice_items;
create trigger trg_invoice_items_immutable
  before update or delete on public.invoice_items
  for each row execute function public.guard_invoice_items_immutability();

-- 6. ENABLE STRICT RLS ON ALL PHASE 4 TABLES
alter table public.payment_gateway_settings enable row level security;
alter table public.shipping_pincode_rules enable row level security;
alter table public.payments enable row level security;
alter table public.payment_attempts enable row level security;
alter table public.payment_webhook_events enable row level security;
alter table public.payment_refunds enable row level security;
alter table public.payment_stock_reservations enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;

-- payment_gateway_settings: Admin settings/orders read; only settings.manage writes
drop policy if exists "Admins view payment gateway settings" on public.payment_gateway_settings;
create policy "Admins view payment gateway settings" on public.payment_gateway_settings
  for select to authenticated
  using (public.has_admin_permission('settings.manage') or public.has_admin_permission('orders.view'));

drop policy if exists "Settings admins update payment gateway settings" on public.payment_gateway_settings;
create policy "Settings admins update payment gateway settings" on public.payment_gateway_settings
  for update to authenticated
  using (public.has_admin_permission('settings.manage'))
  with check (public.has_admin_permission('settings.manage'));

-- shipping_pincode_rules: public can view active rules, shipping.manage admins manage
drop policy if exists "Public view active pincode rules" on public.shipping_pincode_rules;
create policy "Public view active pincode rules" on public.shipping_pincode_rules
  for select
  using (is_active = true or public.has_admin_permission('shipping.manage'));

drop policy if exists "Shipping admins manage pincode rules" on public.shipping_pincode_rules;
create policy "Shipping admins manage pincode rules" on public.shipping_pincode_rules
  for all to authenticated
  using (public.has_admin_permission('shipping.manage'))
  with check (public.has_admin_permission('shipping.manage'));

-- payments: customers view only own order payments; orders.view admins view; Edge Functions (service role) write
drop policy if exists "Customers and order admins read payments" on public.payments;
create policy "Customers and order admins read payments" on public.payments
  for select to authenticated
  using (
    customer_id = public.current_customer_profile_id()
    or public.has_admin_permission('orders.view')
  );

-- payment_attempts: customers read own; orders.view admins read
drop policy if exists "Customers and order admins read payment attempts" on public.payment_attempts;
create policy "Customers and order admins read payment attempts" on public.payment_attempts
  for select to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = payment_attempts.order_id
        and o.customer_id = public.current_customer_profile_id()
    )
    or public.has_admin_permission('orders.view')
  );

-- payment_webhook_events: strictly privileged admins only (orders.manage or settings.manage)
drop policy if exists "Privileged admins read webhook events" on public.payment_webhook_events;
create policy "Privileged admins read webhook events" on public.payment_webhook_events
  for select to authenticated
  using (public.has_admin_permission('orders.manage') or public.has_admin_permission('settings.manage'));

-- payment_refunds: customers read own order refunds; returns.manage / orders.view admins read
drop policy if exists "Customers and return admins read refunds" on public.payment_refunds;
create policy "Customers and return admins read refunds" on public.payment_refunds
  for select to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = payment_refunds.order_id
        and o.customer_id = public.current_customer_profile_id()
    )
    or public.has_admin_permission('returns.manage')
    or public.has_admin_permission('orders.view')
  );

-- payment_stock_reservations: inventory.view / orders.view admins read; service functions mutate
drop policy if exists "Inventory and order admins read reservations" on public.payment_stock_reservations;
create policy "Inventory and order admins read reservations" on public.payment_stock_reservations
  for select to authenticated
  using (public.has_admin_permission('inventory.view') or public.has_admin_permission('orders.view'));

-- invoices & invoice_items: customers read own invoices; orders.view / tax.manage admins read
drop policy if exists "Customers and authorized admins read invoices" on public.invoices;
create policy "Customers and authorized admins read invoices" on public.invoices
  for select to authenticated
  using (
    customer_id = public.current_customer_profile_id()
    or public.has_admin_permission('orders.view')
    or public.has_admin_permission('tax.manage')
  );

drop policy if exists "Customers and authorized admins read invoice items" on public.invoice_items;
create policy "Customers and authorized admins read invoice items" on public.invoice_items
  for select to authenticated
  using (
    exists (
      select 1 from public.invoices inv
      where inv.id = invoice_items.invoice_id
        and (
          inv.customer_id = public.current_customer_profile_id()
          or public.has_admin_permission('orders.view')
          or public.has_admin_permission('tax.manage')
        )
    )
  );

-- 7. PUBLIC SAFE GATEWAY CONFIG GETTER (NEVER RETURNS SECRETS)
create or replace function public.get_public_payment_config()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cfg public.payment_gateway_settings%rowtype;
  v_active_key text;
  v_ready boolean;
begin
  select * into v_cfg from public.payment_gateway_settings where id = 1;
  if not found then
    return jsonb_build_object(
      'provider', 'razorpay',
      'gatewayEnabled', false,
      'gatewayMode', 'test',
      'razorpayConfigured', false,
      'publicKeyId', '',
      'currency', 'INR',
      'captureMode', 'automatic',
      'codEnabled', false,
      'codMinOrderInr', 0,
      'codMaxOrderInr', null,
      'codFeeInr', 0
    );
  end if;

  v_active_key := case
    when v_cfg.gateway_mode = 'live' and v_cfg.live_mode_approved = true then v_cfg.razorpay_live_key_id
    else v_cfg.razorpay_test_key_id
  end;

  v_ready := v_cfg.gateway_enabled and length(trim(v_active_key)) > 0;

  return jsonb_build_object(
    'provider', v_cfg.provider,
    'gatewayEnabled', v_cfg.gateway_enabled,
    'gatewayMode', v_cfg.gateway_mode,
    'razorpayConfigured', v_ready,
    'publicKeyId', case when v_ready then v_active_key else '' end,
    'currency', v_cfg.currency,
    'captureMode', v_cfg.capture_mode,
    'codEnabled', v_cfg.cod_enabled,
    'codMinOrderInr', v_cfg.cod_min_order_inr,
    'codMaxOrderInr', v_cfg.cod_max_order_inr,
    'codFeeInr', v_cfg.cod_fee_inr
  );
end;
$$;

-- 8. ATOMIC STOCK RESERVATION RELEASE HELPER
create or replace function public.release_expired_stock_reservations()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_released_count integer := 0;
  v_rec record;
begin
  for v_rec in
    select r.id, r.order_id, r.variant_id, r.location_id, r.quantity
    from public.payment_stock_reservations r
    join public.orders o on o.id = r.order_id
    where r.status = 'active'
      and r.expires_at < timezone('utc', now())
      and o.payment_status in ('created', 'pending', 'not_integrated', 'failed')
    for update of r
  loop
    update public.payment_stock_reservations
    set status = 'expired', updated_at = timezone('utc', now())
    where id = v_rec.id;

    update public.inventory_stock
    set quantity_reserved = greatest(0, quantity_reserved - v_rec.quantity),
        updated_at = timezone('utc', now())
    where variant_id = v_rec.variant_id and location_id = v_rec.location_id;

    update public.orders
    set order_status = case
          when order_status = 'pending_confirmation' and payment_status in ('created', 'pending') then 'payment_failed'
          else order_status
        end,
        payment_status = case
          when payment_status in ('created', 'pending') then 'cancelled'
          else payment_status
        end,
        updated_at = timezone('utc', now())
    where id = v_rec.order_id;

    v_released_count := v_released_count + 1;
  end loop;

  return v_released_count;
end;
$$;

-- 9. SERVER CHECKOUT PREVIEW WITH INTEGER PAISE GST & SHIPPING/PINCODE MATCHING
create or replace function public.preview_storefront_checkout(
  p_address_id uuid default null,
  p_coupon_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer_id uuid;
  v_address public.customer_addresses%rowtype;
  v_inv_settings public.invoice_settings%rowtype;
  v_gateway public.payment_gateway_settings%rowtype;
  v_coupon public.coupons%rowtype;
  v_pincode_rule public.shipping_pincode_rules%rowtype;
  v_has_pincode_rule boolean := false;
  v_pincode_serviceable boolean := true;
  v_pincode_message text := '';
  v_cod_pincode_allowed boolean := true;

  v_items jsonb := '[]'::jsonb;
  v_line_records jsonb := '[]'::jsonb;
  v_subtotal_paise bigint := 0;
  v_discount_paise bigint := 0;
  v_shipping_base_paise bigint := 0;
  v_shipping_taxable_paise bigint := 0;
  v_shipping_cgst_paise bigint := 0;
  v_shipping_sgst_paise bigint := 0;
  v_shipping_igst_paise bigint := 0;
  v_shipping_tax_paise bigint := 0;
  v_shipping_gross_paise bigint := 0;
  v_total_cgst_paise bigint := 0;
  v_total_sgst_paise bigint := 0;
  v_total_igst_paise bigint := 0;
  v_total_tax_paise bigint := 0;
  v_grand_total_paise bigint := 0;

  v_coupon_valid boolean := false;
  v_coupon_reason text := '';
  v_clean_coupon text := upper(trim(coalesce(p_coupon_code, '')));
  v_shipping_note text := 'No active shipping rules configured yet.';
  v_has_unavailable boolean := false;
  v_supply_type text := 'none';
  v_gst_active boolean := false;
  v_pricing_mode text := 'exclusive';
  v_tax_lines jsonb := '[]'::jsonb;
  v_remaining_discount bigint := 0;
  v_line_count integer := 0;
  v_idx integer := 0;

  v_rec record;
  v_line_gross bigint;
  v_line_disc bigint;
  v_post_disc bigint;
  v_line_taxable bigint;
  v_line_tax bigint;
  v_line_cgst bigint;
  v_line_sgst bigint;
  v_line_igst bigint;
  v_line_total bigint;
  v_rate_sum numeric(6,4);
  v_matched_rate numeric(12,2);
  v_matched_threshold numeric(12,2);
  v_matched_note text;
begin
  perform public.release_expired_stock_reservations();

  v_customer_id := public.current_customer_profile_id();
  if v_customer_id is null then
    raise exception 'Customer session required for checkout preview';
  end if;

  if p_address_id is not null then
    select * into v_address
    from public.customer_addresses
    where id = p_address_id and customer_id = v_customer_id;
  end if;

  select * into v_inv_settings from public.invoice_settings where id = 1;
  select * into v_gateway from public.payment_gateway_settings where id = 1;
  v_pricing_mode := coalesce(v_inv_settings.tax_pricing_mode, 'exclusive');

  if coalesce(v_inv_settings.gst_registration_status, 'pending_verification') = 'registered_regular'
     and length(trim(coalesce(v_inv_settings.registered_state, ''))) > 0
     and v_address.id is not null
     and length(trim(coalesce(v_address.state, ''))) > 0 then
    v_gst_active := true;
    if lower(trim(v_inv_settings.registered_state)) = lower(trim(v_address.state)) then
      v_supply_type := 'intrastate';
    else
      v_supply_type := 'interstate';
    end if;
  end if;

  -- Gather cart lines with integer paise prices & summed active GST rate
  for v_rec in
    select
      ci.variant_id,
      ci.quantity,
      pv.product_id,
      pv.sku,
      pv.label as variant_label,
      pv.base_price,
      pv.mrp,
      pv.sale_price,
      pv.sale_starts_at,
      pv.sale_ends_at,
      pv.is_active as variant_active,
      p.name as product_name,
      p.slug as product_slug,
      p.status as product_status,
      p.tax_profile_id,
      coalesce(nullif(trim(p.hsn_sac_code), ''), coalesce(tp.hsn_sac_code, '')) as hsn_sac_code,
      coalesce((
        select greatest(0, sum(s.quantity_on_hand - s.quantity_reserved))
        from public.inventory_stock s
        where s.variant_id = pv.id
      ), 0) as available_qty,
      coalesce((
        select sum(tr.rate_percent)
        from public.tax_rates tr
        join public.tax_components tc on tc.id = tr.tax_component_id
        where tr.tax_profile_id = p.tax_profile_id
          and tr.is_active = true
          and tc.is_active = true
          and tr.effective_from <= current_date
          and (tr.effective_to is null or tr.effective_to >= current_date)
          and upper(tc.code) in ('CGST', 'SGST')
      ), 0) as intra_rate_sum,
      coalesce((
        select sum(tr.rate_percent)
        from public.tax_rates tr
        join public.tax_components tc on tc.id = tr.tax_component_id
        where tr.tax_profile_id = p.tax_profile_id
          and tr.is_active = true
          and tc.is_active = true
          and tr.effective_from <= current_date
          and (tr.effective_to is null or tr.effective_to >= current_date)
          and upper(tc.code) = 'IGST'
      ), 0) as igst_rate_sum
    from public.carts c
    join public.cart_items ci on ci.cart_id = c.id
    join public.product_variants pv on pv.id = ci.variant_id
    join public.products p on p.id = pv.product_id
    left join public.tax_profiles tp on tp.id = p.tax_profile_id
    where c.customer_id = v_customer_id
    order by ci.created_at asc
  loop
    declare
      v_unit_price numeric(12,2);
      v_unit_paise bigint;
      v_item_available boolean;
    begin
      if v_rec.sale_price is not null
         and v_rec.sale_price < v_rec.base_price
         and (v_rec.sale_starts_at is null or timezone('utc', now()) >= v_rec.sale_starts_at)
         and (v_rec.sale_ends_at is null or timezone('utc', now()) <= v_rec.sale_ends_at) then
        v_unit_price := v_rec.sale_price;
      else
        v_unit_price := v_rec.base_price;
      end if;

      v_unit_paise := round(v_unit_price * 100)::bigint;
      v_line_gross := v_unit_paise * v_rec.quantity;
      v_item_available := v_rec.product_status = 'active'
        and v_rec.variant_active = true
        and v_rec.available_qty >= v_rec.quantity;

      if not v_item_available then
        v_has_unavailable := true;
      end if;

      v_subtotal_paise := v_subtotal_paise + v_line_gross;
      v_line_count := v_line_count + 1;

      v_line_records := v_line_records || jsonb_build_object(
        'variantId', v_rec.variant_id,
        'productId', v_rec.product_id,
        'productName', v_rec.product_name,
        'productSlug', v_rec.product_slug,
        'variantLabel', v_rec.variant_label,
        'sku', v_rec.sku,
        'hsnSacCode', v_rec.hsn_sac_code,
        'quantity', v_rec.quantity,
        'unitPricePaise', v_unit_paise,
        'mrp', v_rec.mrp,
        'grossPaise', v_line_gross,
        'gstRatePercent', case
          when not v_gst_active then 0
          when v_supply_type = 'interstate' then coalesce(nullif(v_rec.igst_rate_sum, 0), v_rec.intra_rate_sum, 0)
          else coalesce(nullif(v_rec.intra_rate_sum, 0), v_rec.igst_rate_sum, 0)
        end,
        'availableQty', v_rec.available_qty,
        'isAvailable', v_item_available
      );
    end;
  end loop;

  -- Coupon validation against INR subtotal
  if length(v_clean_coupon) > 0 and v_subtotal_paise > 0 then
    select * into v_coupon
    from public.coupons
    where code = v_clean_coupon
      and is_active = true
      and (starts_at is null or timezone('utc', now()) >= starts_at)
      and (ends_at is null or timezone('utc', now()) <= ends_at);

    if not found then
      v_coupon_reason := 'Coupon code is invalid or expired.';
    elsif (v_subtotal_paise::numeric / 100.0) < v_coupon.min_order_amount then
      v_coupon_reason := format('Minimum order ₹%s required for this coupon.', v_coupon.min_order_amount);
    elsif v_coupon.usage_limit is not null and v_coupon.used_count >= v_coupon.usage_limit then
      v_coupon_reason := 'Coupon usage limit reached.';
    else
      v_coupon_valid := true;
      v_coupon_reason := format('Coupon %s applied.', v_coupon.code);
      if v_coupon.discount_type = 'percentage' then
        v_discount_paise := round((v_subtotal_paise * v_coupon.discount_value) / 100.0)::bigint;
        if v_coupon.max_discount_amount is not null then
          v_discount_paise := least(v_discount_paise, round(v_coupon.max_discount_amount * 100)::bigint);
        end if;
      else
        v_discount_paise := least(v_subtotal_paise, round(v_coupon.discount_value * 100)::bigint);
      end if;
      v_discount_paise := least(v_subtotal_paise, greatest(0, v_discount_paise));
    end if;
  end if;

  -- Allocate discount across lines & compute integer-paise GST per line
  v_remaining_discount := v_discount_paise;
  for v_idx in 0 .. greatest(-1, v_line_count - 1) loop
    declare
      v_item jsonb := v_line_records -> v_idx;
    begin
      v_line_gross := (v_item ->> 'grossPaise')::bigint;
      if v_idx = v_line_count - 1 then
        v_line_disc := least(v_line_gross, v_remaining_discount);
      elsif v_subtotal_paise > 0 then
        v_line_disc := least(v_line_gross, floor((v_discount_paise * v_line_gross)::numeric / v_subtotal_paise::numeric)::bigint);
      else
        v_line_disc := 0;
      end if;
      v_remaining_discount := greatest(0, v_remaining_discount - v_line_disc);
      v_post_disc := greatest(0, v_line_gross - v_line_disc);
      v_rate_sum := coalesce((v_item ->> 'gstRatePercent')::numeric, 0);

      if not v_gst_active or v_rate_sum <= 0 or v_post_disc <= 0 then
        v_line_taxable := v_post_disc;
        v_line_tax := 0;
        v_line_cgst := 0;
        v_line_sgst := 0;
        v_line_igst := 0;
        v_line_total := v_post_disc;
      elsif v_pricing_mode = 'inclusive' then
        v_line_total := v_post_disc;
        v_line_taxable := round((v_line_total * 100.0) / (100.0 + v_rate_sum))::bigint;
        v_line_tax := greatest(0, v_line_total - v_line_taxable);
        if v_supply_type = 'interstate' then
          v_line_igst := v_line_tax;
          v_line_cgst := 0;
          v_line_sgst := 0;
        else
          v_line_cgst := floor(v_line_tax / 2.0)::bigint;
          v_line_sgst := v_line_tax - v_line_cgst;
          v_line_igst := 0;
        end if;
      else
        v_line_taxable := v_post_disc;
        v_line_tax := round((v_line_taxable * v_rate_sum) / 100.0)::bigint;
        if v_supply_type = 'interstate' then
          v_line_igst := v_line_tax;
          v_line_cgst := 0;
          v_line_sgst := 0;
        else
          v_line_cgst := floor(v_line_tax / 2.0)::bigint;
          v_line_sgst := v_line_tax - v_line_cgst;
          v_line_igst := 0;
        end if;
        v_line_total := v_line_taxable + v_line_tax;
      end if;

      v_total_cgst_paise := v_total_cgst_paise + v_line_cgst;
      v_total_sgst_paise := v_total_sgst_paise + v_line_sgst;
      v_total_igst_paise := v_total_igst_paise + v_line_igst;

      v_items := v_items || jsonb_build_object(
        'variantId', v_item ->> 'variantId',
        'productId', v_item ->> 'productId',
        'productName', v_item ->> 'productName',
        'productSlug', v_item ->> 'productSlug',
        'variantLabel', v_item ->> 'variantLabel',
        'sku', v_item ->> 'sku',
        'hsnSacCode', v_item ->> 'hsnSacCode',
        'quantity', (v_item ->> 'quantity')::integer,
        'unitPrice', round((v_item ->> 'unitPricePaise')::numeric / 100.0, 2),
        'unitPricePaise', (v_item ->> 'unitPricePaise')::bigint,
        'mrp', (v_item -> 'mrp'),
        'discountAmount', round(v_line_disc::numeric / 100.0, 2),
        'discountPaise', v_line_disc,
        'taxableAmount', round(v_line_taxable::numeric / 100.0, 2),
        'taxableValuePaise', v_line_taxable,
        'gstRatePercent', v_rate_sum,
        'cgstPaise', v_line_cgst,
        'sgstPaise', v_line_sgst,
        'igstPaise', v_line_igst,
        'taxAmount', round(v_line_tax::numeric / 100.0, 2),
        'lineTotal', round(v_line_total::numeric / 100.0, 2),
        'lineTotalPaise', v_line_total,
        'availableQty', (v_item ->> 'availableQty')::integer,
        'isAvailable', (v_item ->> 'isAvailable')::boolean
      );
    end;
  end loop;

  -- Check optional shipping_pincode_rules longest prefix match first
  if v_address.id is not null and length(trim(v_address.postal_code)) > 0 then
    select * into v_pincode_rule
    from public.shipping_pincode_rules
    where is_active = true
      and trim(v_address.postal_code) like trim(pincode_prefix) || '%'
    order by length(trim(pincode_prefix)) desc
    limit 1;
    if found then
      v_has_pincode_rule := true;
      v_pincode_serviceable := v_pincode_rule.is_serviceable;
      v_cod_pincode_allowed := v_pincode_rule.cod_allowed;
      if not v_pincode_serviceable then
        v_pincode_message := coalesce(nullif(v_pincode_rule.notes, ''), 'Delivery is currently unavailable for this PIN code.');
        v_has_unavailable := true;
      elsif v_pincode_rule.estimated_days_min is not null then
        v_pincode_message := format('Estimated delivery in %s–%s business days.',
          v_pincode_rule.estimated_days_min,
          coalesce(v_pincode_rule.estimated_days_max, v_pincode_rule.estimated_days_min));
      end if;
    end if;
  end if;

  -- Evaluate state-aware shipping_rules against delivery state (or general IN rule)
  select sr.flat_rate, sr.free_shipping_threshold, sr.handling_note
  into v_matched_rate, v_matched_threshold, v_matched_note
  from public.shipping_rules sr
  join public.shipping_zones sz on sz.id = sr.zone_id
  where sr.is_active = true
    and sz.is_active = true
    and (
      (v_has_pincode_rule and v_pincode_rule.zone_id is not null and sz.id = v_pincode_rule.zone_id)
      or (v_address.id is not null and exists (
        select 1 from unnest(sz.states) st where lower(trim(st)) = lower(trim(v_address.state))
      ))
      or cardinality(sz.states) = 0
    )
  order by
    case
      when v_has_pincode_rule and v_pincode_rule.zone_id = sz.id then 0
      when v_address.id is not null and exists (
        select 1 from unnest(sz.states) st where lower(trim(st)) = lower(trim(v_address.state))
      ) then 1
      else 2
    end asc,
    sr.flat_rate asc
  limit 1;

  if v_has_pincode_rule and v_pincode_rule.shipping_override_inr is not null and v_subtotal_paise > 0 then
    v_shipping_base_paise := round(v_pincode_rule.shipping_override_inr * 100)::bigint;
    v_shipping_note := coalesce(nullif(v_pincode_message, ''), 'Pincode-specific shipping rate applied.');
  elsif found and v_subtotal_paise > 0 then
    if v_matched_threshold is not null and ((v_subtotal_paise - v_discount_paise)::numeric / 100.0) >= v_matched_threshold then
      v_shipping_base_paise := 0;
      v_shipping_note := format('Free shipping applied (orders ₹%s+).', v_matched_threshold);
    else
      v_shipping_base_paise := round(v_matched_rate * 100)::bigint;
      v_shipping_note := coalesce(nullif(v_matched_note, ''), 'Standard shipping applied.');
    end if;
  end if;

  -- Optional shipping GST
  if v_gst_active and coalesce(v_inv_settings.shipping_taxable, false) = true
     and coalesce(v_inv_settings.shipping_gst_rate, 0) > 0
     and v_shipping_base_paise > 0 then
    if v_pricing_mode = 'inclusive' then
      v_shipping_gross_paise := v_shipping_base_paise;
      v_shipping_taxable_paise := round((v_shipping_gross_paise * 100.0) / (100.0 + v_inv_settings.shipping_gst_rate))::bigint;
      v_shipping_tax_paise := greatest(0, v_shipping_gross_paise - v_shipping_taxable_paise);
    else
      v_shipping_taxable_paise := v_shipping_base_paise;
      v_shipping_tax_paise := round((v_shipping_taxable_paise * v_inv_settings.shipping_gst_rate) / 100.0)::bigint;
      v_shipping_gross_paise := v_shipping_taxable_paise + v_shipping_tax_paise;
    end if;

    if v_supply_type = 'interstate' then
      v_shipping_igst_paise := v_shipping_tax_paise;
    else
      v_shipping_cgst_paise := floor(v_shipping_tax_paise / 2.0)::bigint;
      v_shipping_sgst_paise := v_shipping_tax_paise - v_shipping_cgst_paise;
    end if;

    v_total_cgst_paise := v_total_cgst_paise + v_shipping_cgst_paise;
    v_total_sgst_paise := v_total_sgst_paise + v_shipping_sgst_paise;
    v_total_igst_paise := v_total_igst_paise + v_shipping_igst_paise;
  else
    v_shipping_taxable_paise := v_shipping_base_paise;
    v_shipping_gross_paise := v_shipping_base_paise;
  end if;

  v_total_tax_paise := v_total_cgst_paise + v_total_sgst_paise + v_total_igst_paise;

  if v_pricing_mode = 'inclusive' then
    v_grand_total_paise := greatest(0, v_subtotal_paise - v_discount_paise) + v_shipping_gross_paise;
  else
    v_grand_total_paise := greatest(0, v_subtotal_paise - v_discount_paise) + v_shipping_base_paise + v_total_tax_paise;
  end if;

  if v_gst_active and v_total_tax_paise > 0 then
    if v_supply_type = 'intrastate' then
      v_tax_lines := jsonb_build_array(
        jsonb_build_object(
          'componentCode', 'CGST',
          'componentName', 'Central GST',
          'ratePercent', 0,
          'taxableAmount', round((v_grand_total_paise - v_total_tax_paise)::numeric / 100.0, 2),
          'taxAmount', round(v_total_cgst_paise::numeric / 100.0, 2)
        ),
        jsonb_build_object(
          'componentCode', 'SGST',
          'componentName', 'State GST',
          'ratePercent', 0,
          'taxableAmount', round((v_grand_total_paise - v_total_tax_paise)::numeric / 100.0, 2),
          'taxAmount', round(v_total_sgst_paise::numeric / 100.0, 2)
        )
      );
    else
      v_tax_lines := jsonb_build_array(
        jsonb_build_object(
          'componentCode', 'IGST',
          'componentName', 'Integrated GST',
          'ratePercent', 0,
          'taxableAmount', round((v_grand_total_paise - v_total_tax_paise)::numeric / 100.0, 2),
          'taxAmount', round(v_total_igst_paise::numeric / 100.0, 2)
        )
      );
    end if;
  end if;

  return jsonb_build_object(
    'items', v_items,
    'subtotal', round(v_subtotal_paise::numeric / 100.0, 2),
    'subtotalPaise', v_subtotal_paise,
    'discount', round(v_discount_paise::numeric / 100.0, 2),
    'discountPaise', v_discount_paise,
    'couponValid', v_coupon_valid,
    'couponCode', case when v_coupon_valid then v_coupon.code else null end,
    'couponReason', v_coupon_reason,
    'shipping', round(v_shipping_base_paise::numeric / 100.0, 2),
    'shippingPaise', v_shipping_base_paise,
    'shippingNote', v_shipping_note,
    'tax', round(v_total_tax_paise::numeric / 100.0, 2),
    'taxPaise', v_total_tax_paise,
    'taxConfigured', v_gst_active,
    'taxPricingMode', v_pricing_mode,
    'gstSupplyType', v_supply_type,
    'taxLines', v_tax_lines,
    'total', round(v_grand_total_paise::numeric / 100.0, 2),
    'totalPaise', v_grand_total_paise,
    'hasUnavailableItems', v_has_unavailable,
    'pincodeServiceable', v_pincode_serviceable,
    'pincodeMessage', v_pincode_message,
    'codAllowedForAddress', coalesce(v_gateway.cod_enabled, false) and v_cod_pincode_allowed
  );
end;
$$;

-- 10. CREATE CONCURRENCY-SAFE INVOICE SNAPSHOT ON VERIFIED PAYMENT OR TRIGGER
create or replace function public.create_order_invoice_snapshot(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.invoices%rowtype;
  v_order public.orders%rowtype;
  v_address public.order_address_snapshots%rowtype;
  v_inv_settings public.invoice_settings%rowtype;
  v_store public.store_settings%rowtype;
  v_seq integer;
  v_invoice_number text;
  v_doc_kind text;
  v_invoice_id uuid;
  v_cgst_total bigint := 0;
  v_sgst_total bigint := 0;
  v_igst_total bigint := 0;
  v_taxable_total bigint := 0;
  v_item record;
begin
  select * into v_existing from public.invoices where order_id = p_order_id;
  if found then
    return jsonb_build_object(
      'invoiceId', v_existing.id,
      'invoiceNumber', v_existing.invoice_number,
      'alreadyExisted', true
    );
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order % not found for invoice creation', p_order_id;
  end if;

  select * into v_address
  from public.order_address_snapshots
  where order_id = p_order_id and address_type = 'shipping'
  limit 1;

  select * into v_inv_settings from public.invoice_settings where id = 1 for update;
  select * into v_store from public.store_settings where id = 1;

  v_seq := coalesce(v_inv_settings.next_sequence_number, 1);
  v_invoice_number := coalesce(nullif(trim(v_inv_settings.invoice_prefix), ''), 'ALR-INV-') || lpad(v_seq::text, 6, '0');

  update public.invoice_settings
  set next_sequence_number = v_seq + 1,
      updated_at = timezone('utc', now())
  where id = 1;

  v_doc_kind := case
    when coalesce(v_inv_settings.gst_registration_status, 'pending_verification') = 'registered_regular' then 'tax_invoice'
    else 'bill_of_supply'
  end;

  for v_item in
    select * from public.order_items where order_id = p_order_id
  loop
    v_taxable_total := v_taxable_total + round(v_item.taxable_amount * 100)::bigint;
    v_cgst_total := v_cgst_total + round(v_item.cgst_amount * 100)::bigint;
    v_sgst_total := v_sgst_total + round(v_item.sgst_amount * 100)::bigint;
    v_igst_total := v_igst_total + round(v_item.igst_amount * 100)::bigint;
  end loop;

  insert into public.invoices (
    invoice_number,
    order_id,
    customer_id,
    document_kind,
    gst_registration_status,
    supply_type,
    tax_pricing_mode,
    seller_snapshot,
    buyer_snapshot,
    subtotal_paise,
    discount_paise,
    shipping_paise,
    taxable_paise,
    cgst_paise,
    sgst_paise,
    igst_paise,
    total_tax_paise,
    grand_total_paise
  ) values (
    v_invoice_number,
    p_order_id,
    v_order.customer_id,
    v_doc_kind,
    coalesce(v_inv_settings.gst_registration_status, 'pending_verification'),
    coalesce(v_order.gst_supply_type, 'none'),
    coalesce(v_order.tax_pricing_mode_snapshot, 'exclusive'),
    jsonb_build_object(
      'brandName', coalesce(v_store.store_name, 'ANEXIA'),
      'legalEntityName', coalesce(nullif(v_inv_settings.legal_entity_name, ''), coalesce(v_store.legal_business_name, 'ANEXIA')),
      'gstin', coalesce(v_inv_settings.gstin, ''),
      'registeredState', coalesce(v_inv_settings.registered_state, ''),
      'registeredAddress', coalesce(v_inv_settings.registered_address, ''),
      'supportEmail', coalesce(v_store.support_email, ''),
      'supportPhone', coalesce(v_store.support_phone, ''),
      'footerNote', coalesce(v_inv_settings.footer_note, '')
    ),
    jsonb_build_object(
      'name', v_order.customer_name_snapshot,
      'email', v_order.customer_email_snapshot,
      'phone', v_order.customer_phone_snapshot,
      'line1', coalesce(v_address.line1, ''),
      'line2', coalesce(v_address.line2, ''),
      'city', coalesce(v_address.city, ''),
      'state', coalesce(v_address.state, ''),
      'postalCode', coalesce(v_address.postal_code, ''),
      'countryCode', coalesce(v_address.country_code, 'IN')
    ),
    coalesce(nullif(v_order.subtotal_paise, 0), round(v_order.subtotal_amount * 100)::bigint),
    coalesce(v_order.discount_paise, round(v_order.discount_amount * 100)::bigint),
    coalesce(v_order.shipping_paise, round(v_order.shipping_amount * 100)::bigint),
    greatest(v_taxable_total, greatest(0, coalesce(v_order.total_paise, round(v_order.total_amount * 100)::bigint) - coalesce(v_order.tax_paise, round(v_order.tax_amount * 100)::bigint))),
    v_cgst_total,
    v_sgst_total,
    v_igst_total,
    coalesce(v_order.tax_paise, round(v_order.tax_amount * 100)::bigint),
    coalesce(nullif(v_order.total_paise, 0), round(v_order.total_amount * 100)::bigint)
  ) returning id into v_invoice_id;

  insert into public.invoice_items (
    invoice_id,
    order_item_id,
    product_name,
    variant_label,
    sku,
    hsn_sac_code,
    quantity,
    unit_price_paise,
    discount_paise,
    taxable_value_paise,
    gst_rate_percent,
    cgst_paise,
    sgst_paise,
    igst_paise,
    line_total_paise
  )
  select
    v_invoice_id,
    oi.id,
    oi.product_name_snapshot,
    oi.variant_label_snapshot,
    oi.sku_snapshot,
    oi.hsn_sac_snapshot,
    oi.quantity,
    round(oi.unit_price_snapshot * 100)::bigint,
    round(oi.discount_amount * 100)::bigint,
    round(oi.taxable_amount * 100)::bigint,
    oi.gst_rate_percent,
    round(oi.cgst_amount * 100)::bigint,
    round(oi.sgst_amount * 100)::bigint,
    round(oi.igst_amount * 100)::bigint,
    round(oi.line_total * 100)::bigint
  from public.order_items oi
  where oi.order_id = p_order_id;

  update public.orders
  set invoice_number = v_invoice_number,
      updated_at = timezone('utc', now())
  where id = p_order_id;

  return jsonb_build_object(
    'invoiceId', v_invoice_id,
    'invoiceNumber', v_invoice_number,
    'alreadyExisted', false
  );
end;
$$;

-- 11. CREATE CHECKOUT ORDER & ATOMIC STOCK RESERVATION FOR ONLINE RAZORPAY PAYMENT
create or replace function public.create_checkout_order_for_payment(
  p_address_id uuid,
  p_coupon_code text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer_id uuid;
  v_profile public.customer_profiles%rowtype;
  v_address public.customer_addresses%rowtype;
  v_gateway public.payment_gateway_settings%rowtype;
  v_preview jsonb;
  v_existing_order public.orders%rowtype;
  v_order_id uuid;
  v_order_number text;
  v_location_id uuid;
  v_expires_at timestamptz;
  v_item jsonb;
  v_stock public.inventory_stock%rowtype;
  v_qty integer;
  v_variant_id uuid;
  v_inv_settings public.invoice_settings%rowtype;
  v_store public.store_settings%rowtype;
begin
  v_customer_id := public.current_customer_profile_id();
  if v_customer_id is null then
    raise exception 'Authentication required before initiating payment.';
  end if;

  if p_idempotency_key is not null and length(trim(p_idempotency_key)) > 0 then
    select * into v_existing_order
    from public.orders
    where customer_id = v_customer_id
      and idempotency_key = trim(p_idempotency_key)
      and payment_status in ('created', 'pending', 'captured')
    limit 1;
    if found then
      return jsonb_build_object(
        'orderId', v_existing_order.id,
        'orderNumber', v_existing_order.order_number,
        'totalPaise', coalesce(nullif(v_existing_order.total_paise, 0), round(v_existing_order.total_amount * 100)::bigint),
        'totalAmount', v_existing_order.total_amount,
        'paymentStatus', v_existing_order.payment_status,
        'reused', true
      );
    end if;
  end if;

  select * into v_profile from public.customer_profiles where id = v_customer_id;
  select * into v_address from public.customer_addresses where id = p_address_id and customer_id = v_customer_id;
  if not found then
    raise exception 'Selected delivery address was not found.';
  end if;

  select * into v_gateway from public.payment_gateway_settings where id = 1;
  select * into v_inv_settings from public.invoice_settings where id = 1;
  select * into v_store from public.store_settings where id = 1;

  v_preview := public.preview_storefront_checkout(p_address_id, p_coupon_code);
  if coalesce((v_preview ->> 'hasUnavailableItems')::boolean, false) = true then
    raise exception 'One or more items are unavailable or out of stock, or PIN code is non-serviceable.';
  end if;
  if jsonb_array_length(coalesce(v_preview -> 'items', '[]'::jsonb)) = 0 then
    raise exception 'Your bag is empty.';
  end if;

  select id into v_location_id
  from public.inventory_locations
  where is_active = true
  order by is_default desc, created_at asc
  limit 1;
  if v_location_id is null then
    raise exception 'No active inventory warehouse location configured.';
  end if;

  v_expires_at := timezone('utc', now()) + make_interval(mins => coalesce(v_gateway.reservation_ttl_minutes, 20));
  v_order_number := 'ALR-' || to_char(timezone('Asia/Kolkata', now()), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.orders (
    order_number,
    customer_id,
    customer_email_snapshot,
    customer_name_snapshot,
    customer_phone_snapshot,
    currency,
    order_status,
    payment_status,
    fulfilment_status,
    payment_method,
    gst_supply_type,
    tax_pricing_mode_snapshot,
    subtotal_amount,
    discount_amount,
    shipping_amount,
    tax_amount,
    total_amount,
    subtotal_paise,
    discount_paise,
    shipping_paise,
    tax_paise,
    total_paise,
    coupon_code_snapshot,
    business_snapshot,
    idempotency_key
  ) values (
    v_order_number,
    v_customer_id,
    v_profile.email,
    coalesce(nullif(v_address.recipient_name, ''), v_profile.full_name, v_profile.email),
    coalesce(nullif(v_address.phone, ''), v_profile.phone, ''),
    'INR',
    'pending_confirmation',
    'pending',
    'unfulfilled',
    'razorpay',
    coalesce(v_preview ->> 'gstSupplyType', 'none'),
    coalesce(v_preview ->> 'taxPricingMode', 'exclusive'),
    (v_preview ->> 'subtotal')::numeric,
    (v_preview ->> 'discount')::numeric,
    (v_preview ->> 'shipping')::numeric,
    (v_preview ->> 'tax')::numeric,
    (v_preview ->> 'total')::numeric,
    (v_preview ->> 'subtotalPaise')::bigint,
    (v_preview ->> 'discountPaise')::bigint,
    (v_preview ->> 'shippingPaise')::bigint,
    (v_preview ->> 'taxPaise')::bigint,
    (v_preview ->> 'totalPaise')::bigint,
    v_preview ->> 'couponCode',
    jsonb_build_object(
      'storeName', coalesce(v_store.store_name, 'ANEXIA'),
      'legalEntityName', coalesce(v_inv_settings.legal_entity_name, ''),
      'gstin', coalesce(v_inv_settings.gstin, ''),
      'registeredState', coalesce(v_inv_settings.registered_state, ''),
      'gstRegistrationStatus', coalesce(v_inv_settings.gst_registration_status, 'pending_verification')
    ),
    nullif(trim(coalesce(p_idempotency_key, '')), '')
  ) returning id into v_order_id;

  insert into public.order_address_snapshots (
    order_id, address_type, recipient_name, phone, line1, line2, city, state, postal_code, country_code
  ) values (
    v_order_id, 'shipping', v_address.recipient_name, v_address.phone,
    v_address.line1, v_address.line2, v_address.city, v_address.state, v_address.postal_code, v_address.country_code
  );

  for v_item in select * from jsonb_array_elements(v_preview -> 'items') loop
    v_variant_id := (v_item ->> 'variantId')::uuid;
    v_qty := (v_item ->> 'quantity')::integer;

    select * into v_stock
    from public.inventory_stock
    where variant_id = v_variant_id and location_id = v_location_id
    for update;

    if not found or (v_stock.quantity_on_hand - v_stock.quantity_reserved) < v_qty then
      raise exception 'Insufficient available stock for SKU %', v_item ->> 'sku';
    end if;

    update public.inventory_stock
    set quantity_reserved = quantity_reserved + v_qty,
        updated_at = timezone('utc', now())
    where id = v_stock.id;

    insert into public.payment_stock_reservations (
      order_id, variant_id, location_id, quantity, status, expires_at
    ) values (
      v_order_id, v_variant_id, v_location_id, v_qty, 'active', v_expires_at
    );

    insert into public.order_items (
      order_id,
      product_id,
      variant_id,
      product_name_snapshot,
      variant_label_snapshot,
      sku_snapshot,
      hsn_sac_snapshot,
      gst_rate_percent,
      quantity,
      unit_price_snapshot,
      mrp_snapshot,
      discount_amount,
      taxable_amount,
      cgst_amount,
      sgst_amount,
      igst_amount,
      tax_amount,
      line_total
    ) values (
      v_order_id,
      (v_item ->> 'productId')::uuid,
      v_variant_id,
      v_item ->> 'productName',
      v_item ->> 'variantLabel',
      v_item ->> 'sku',
      coalesce(v_item ->> 'hsnSacCode', ''),
      coalesce((v_item ->> 'gstRatePercent')::numeric, 0),
      v_qty,
      (v_item ->> 'unitPrice')::numeric,
      case when (v_item -> 'mrp') is null or (v_item ->> 'mrp') is null then null else (v_item ->> 'mrp')::numeric end,
      coalesce((v_item ->> 'discountAmount')::numeric, 0),
      coalesce((v_item ->> 'taxableAmount')::numeric, 0),
      round(coalesce((v_item ->> 'cgstPaise')::numeric, 0) / 100.0, 2),
      round(coalesce((v_item ->> 'sgstPaise')::numeric, 0) / 100.0, 2),
      round(coalesce((v_item ->> 'igstPaise')::numeric, 0) / 100.0, 2),
      coalesce((v_item ->> 'taxAmount')::numeric, 0),
      (v_item ->> 'lineTotal')::numeric
    );
  end loop;

  insert into public.order_tax_lines (order_id, component_code, component_name, rate_percent, taxable_amount, tax_amount)
  select
    v_order_id,
    tl ->> 'componentCode',
    tl ->> 'componentName',
    coalesce((tl ->> 'ratePercent')::numeric, 0),
    coalesce((tl ->> 'taxableAmount')::numeric, 0),
    coalesce((tl ->> 'taxAmount')::numeric, 0)
  from jsonb_array_elements(coalesce(v_preview -> 'taxLines', '[]'::jsonb)) tl;

  insert into public.order_events (order_id, from_status, to_status, note)
  values (v_order_id, null, 'pending_confirmation', 'Order created and stock reserved pending Razorpay payment verification.');

  return jsonb_build_object(
    'orderId', v_order_id,
    'orderNumber', v_order_number,
    'totalPaise', (v_preview ->> 'totalPaise')::bigint,
    'totalAmount', (v_preview ->> 'total')::numeric,
    'paymentStatus', 'pending',
    'reused', false
  );
end;
$$;

-- 12. ATOMIC PAYMENT CAPTURE FINALIZATION (CALLED BY VERIFY OR WEBHOOK EDGE FUNCTIONS)
create or replace function public.finalize_verified_payment_capture(
  p_order_id uuid,
  p_razorpay_order_id text,
  p_razorpay_payment_id text,
  p_signature_verified boolean,
  p_method_detail text default '',
  p_source text default 'verify'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_res record;
  v_stock public.inventory_stock%rowtype;
  v_before integer;
  v_after integer;
  v_stock_shortfall boolean := false;
  v_inv_res jsonb;
  v_coupon public.coupons%rowtype;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order % not found during capture finalization.', p_order_id;
  end if;

  if v_order.payment_status = 'captured' then
    v_inv_res := public.create_order_invoice_snapshot(p_order_id);
    return jsonb_build_object(
      'orderId', p_order_id,
      'orderNumber', v_order.order_number,
      'alreadyCaptured', true,
      'invoiceNumber', v_inv_res ->> 'invoiceNumber'
    );
  end if;

  -- Commit active reservations OR allocate directly if reservation had expired
  for v_res in
    select oi.variant_id, oi.quantity, oi.sku_snapshot,
           psr.id as reservation_id, psr.location_id as res_location_id, psr.status as res_status
    from public.order_items oi
    left join public.payment_stock_reservations psr
      on psr.order_id = oi.order_id and psr.variant_id = oi.variant_id
    where oi.order_id = p_order_id
  loop
    select * into v_stock
    from public.inventory_stock
    where variant_id = v_res.variant_id
      and (v_res.res_location_id is null or location_id = v_res.res_location_id)
    order by quantity_on_hand desc
    limit 1
    for update;

    if found then
      v_before := v_stock.quantity_on_hand;
      if v_res.res_status = 'active' then
        v_after := greatest(0, v_before - v_res.quantity);
        update public.inventory_stock
        set quantity_on_hand = v_after,
            quantity_reserved = greatest(0, quantity_reserved - v_res.quantity),
            updated_at = timezone('utc', now())
        where id = v_stock.id;

        update public.payment_stock_reservations
        set status = 'committed', updated_at = timezone('utc', now())
        where id = v_res.reservation_id;
      elsif v_before >= v_res.quantity then
        v_after := v_before - v_res.quantity;
        update public.inventory_stock
        set quantity_on_hand = v_after,
            updated_at = timezone('utc', now())
        where id = v_stock.id;
      else
        v_after := 0;
        v_stock_shortfall := true;
      end if;

      insert into public.inventory_movements (
        variant_id, location_id, movement_type, quantity_delta, balance_before, balance_after, reference_type, reference_id, notes
      ) values (
        v_res.variant_id, v_stock.location_id, 'sale_allocation', -v_res.quantity, v_before, v_after,
        'order', p_order_id, format('Committed on Razorpay capture %s (%s)', p_razorpay_payment_id, p_source)
      );
    else
      v_stock_shortfall := true;
    end if;
  end loop;

  update public.orders
  set payment_status = 'captured',
      order_status = case when order_status in ('pending_confirmation', 'payment_failed') then 'confirmed' else order_status end,
      razorpay_order_id = coalesce(nullif(p_razorpay_order_id, ''), razorpay_order_id),
      razorpay_payment_id = coalesce(nullif(p_razorpay_payment_id, ''), razorpay_payment_id),
      paid_at = coalesce(paid_at, timezone('utc', now())),
      updated_at = timezone('utc', now())
  where id = p_order_id;

  update public.payments
  set status = 'captured',
      razorpay_order_id = coalesce(nullif(p_razorpay_order_id, ''), razorpay_order_id),
      razorpay_payment_id = coalesce(nullif(p_razorpay_payment_id, ''), razorpay_payment_id),
      razorpay_signature_verified = razorpay_signature_verified or p_signature_verified,
      method_detail = case when length(trim(p_method_detail)) > 0 then p_method_detail else method_detail end,
      captured_at = coalesce(captured_at, timezone('utc', now())),
      updated_at = timezone('utc', now())
  where order_id = p_order_id;

  -- Record coupon redemption once captured
  if v_order.coupon_code_snapshot is not null and v_order.discount_amount > 0 then
    select * into v_coupon from public.coupons where code = v_order.coupon_code_snapshot for update;
    if found then
      insert into public.coupon_redemptions (coupon_id, order_id, customer_id, discount_applied)
      values (v_coupon.id, p_order_id, v_order.customer_id, v_order.discount_amount)
      on conflict (coupon_id, order_id) do nothing;

      update public.coupons
      set used_count = used_count + 1,
          updated_at = timezone('utc', now())
      where id = v_coupon.id;
    end if;
  end if;

  -- Clear customer cart safely upon confirmed capture
  if v_order.customer_id is not null then
    delete from public.cart_items
    where cart_id in (select id from public.carts where customer_id = v_order.customer_id);
  end if;

  v_inv_res := public.create_order_invoice_snapshot(p_order_id);

  insert into public.order_events (order_id, from_status, to_status, note)
  values (
    p_order_id,
    v_order.order_status,
    'confirmed',
    format('Razorpay payment %s verified & captured via %s. Invoice %s issued.', p_razorpay_payment_id, p_source, v_inv_res ->> 'invoiceNumber')
  );

  if v_stock_shortfall then
    insert into public.admin_notifications (title, message, severity, entity_type, entity_id)
    values (
      'Delayed capture stock review required',
      format('Order %s payment %s captured after reservation expiry; review stock allocation immediately.', v_order.order_number, p_razorpay_payment_id),
      'critical',
      'order',
      p_order_id::text
    );
  end if;

  insert into public.audit_logs (actor_email, action, entity_type, entity_id, summary)
  values (
    v_order.customer_email_snapshot,
    'payment.captured',
    'order',
    p_order_id::text,
    format('Payment %s captured for %s (%s INR)', p_razorpay_payment_id, v_order.order_number, v_order.total_amount)
  );

  return jsonb_build_object(
    'orderId', p_order_id,
    'orderNumber', v_order.order_number,
    'alreadyCaptured', false,
    'invoiceId', v_inv_res ->> 'invoiceId',
    'invoiceNumber', v_inv_res ->> 'invoiceNumber',
    'stockShortfallWarning', v_stock_shortfall
  );
end;
$$;

-- 13. CONDITIONAL COD ORDER CREATION (ONLY WHEN COD IS ENABLED)
create or replace function public.create_cod_order(
  p_address_id uuid,
  p_coupon_code text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_gateway public.payment_gateway_settings%rowtype;
  v_preview jsonb;
  v_res jsonb;
  v_order_id uuid;
  v_item record;
  v_stock public.inventory_stock%rowtype;
  v_before integer;
  v_after integer;
  v_inv_settings public.invoice_settings%rowtype;
  v_inv_res jsonb;
  v_order_total_inr numeric(12,2);
begin
  select * into v_gateway from public.payment_gateway_settings where id = 1;
  if not found or v_gateway.cod_enabled = false then
    raise exception 'Cash on Delivery is disabled.';
  end if;

  v_preview := public.preview_storefront_checkout(p_address_id, p_coupon_code);
  if coalesce((v_preview ->> 'codAllowedForAddress')::boolean, false) = false then
    raise exception 'Cash on Delivery is not available for the selected PIN code or store configuration.';
  end if;

  v_order_total_inr := (v_preview ->> 'total')::numeric;
  if v_order_total_inr < v_gateway.cod_min_order_inr then
    raise exception 'Minimum order amount for COD is ₹%.', v_gateway.cod_min_order_inr;
  end if;
  if v_gateway.cod_max_order_inr is not null and v_order_total_inr > v_gateway.cod_max_order_inr then
    raise exception 'Maximum order amount for COD is ₹%.', v_gateway.cod_max_order_inr;
  end if;

  v_res := public.create_checkout_order_for_payment(p_address_id, p_coupon_code, p_idempotency_key);
  v_order_id := (v_res ->> 'orderId')::uuid;

  for v_item in
    select oi.variant_id, oi.quantity, psr.id as reservation_id, psr.location_id
    from public.order_items oi
    join public.payment_stock_reservations psr
      on psr.order_id = oi.order_id and psr.variant_id = oi.variant_id and psr.status = 'active'
    where oi.order_id = v_order_id
  loop
    select * into v_stock
    from public.inventory_stock
    where variant_id = v_item.variant_id and location_id = v_item.location_id
    for update;

    v_before := v_stock.quantity_on_hand;
    v_after := greatest(0, v_before - v_item.quantity);

    update public.inventory_stock
    set quantity_on_hand = v_after,
        quantity_reserved = greatest(0, quantity_reserved - v_item.quantity),
        updated_at = timezone('utc', now())
    where id = v_stock.id;

    update public.payment_stock_reservations
    set status = 'committed', updated_at = timezone('utc', now())
    where id = v_item.reservation_id;

    insert into public.inventory_movements (
      variant_id, location_id, movement_type, quantity_delta, balance_before, balance_after, reference_type, reference_id, notes
    ) values (
      v_item.variant_id, v_item.location_id, 'sale_allocation', -v_item.quantity, v_before, v_after,
      'order', v_order_id, 'Committed on COD order placement'
    );
  end loop;

  update public.orders
  set payment_method = 'cod',
      payment_status = 'cod_pending',
      order_status = 'confirmed',
      shipping_amount = shipping_amount + coalesce(v_gateway.cod_fee_inr, 0),
      shipping_paise = shipping_paise + round(coalesce(v_gateway.cod_fee_inr, 0) * 100)::bigint,
      total_amount = total_amount + coalesce(v_gateway.cod_fee_inr, 0),
      total_paise = total_paise + round(coalesce(v_gateway.cod_fee_inr, 0) * 100)::bigint,
      updated_at = timezone('utc', now())
  where id = v_order_id;

  insert into public.payments (
    order_id, customer_id, provider, mode, status, currency, amount_paise, amount_inr, idempotency_key
  )
  select
    o.id, o.customer_id, 'cod', 'cod', 'cod_pending', 'INR', o.total_paise, o.total_amount, o.idempotency_key
  from public.orders o where o.id = v_order_id
  on conflict (order_id) do nothing;

  delete from public.cart_items
  where cart_id in (
    select c.id from public.carts c
    join public.orders o on o.customer_id = c.customer_id
    where o.id = v_order_id
  );

  select * into v_inv_settings from public.invoice_settings where id = 1;
  if coalesce(v_inv_settings.invoice_trigger, 'payment_captured') = 'order_confirmed' then
    v_inv_res := public.create_order_invoice_snapshot(v_order_id);
  end if;

  return jsonb_build_object(
    'orderId', v_order_id,
    'orderNumber', v_res ->> 'orderNumber',
    'totalAmount', v_order_total_inr,
    'paymentMethod', 'cod',
    'paymentStatus', 'cod_pending',
    'invoiceNumber', coalesce(v_inv_res ->> 'invoiceNumber', null)
  );
end;
$$;

-- 14. EXTEND CUSTOMER ORDER DETAIL RPC (STRICTLY ZERO admin_notes EXPOSURE)
create or replace function public.get_customer_order_detail(p_order_number text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer_id uuid;
  v_order record;
  v_addr jsonb;
  v_items jsonb;
  v_tax_lines jsonb;
  v_events jsonb;
  v_shipments jsonb;
  v_invoice record;
begin
  v_customer_id := public.current_customer_profile_id();
  if v_customer_id is null then
    raise exception 'Customer authentication required';
  end if;

  select
    o.id, o.order_number, o.order_status, o.payment_status, o.fulfilment_status,
    o.payment_method, o.gst_supply_type, o.tax_pricing_mode_snapshot,
    o.subtotal_amount, o.discount_amount, o.shipping_amount, o.tax_amount, o.total_amount,
    o.currency, o.coupon_code_snapshot, o.invoice_number, o.razorpay_order_id, o.razorpay_payment_id,
    o.created_at
  into v_order
  from public.orders o
  where o.order_number = p_order_number and o.customer_id = v_customer_id;

  if not found then
    return null;
  end if;

  select id, invoice_number, pdf_storage_path
  into v_invoice
  from public.invoices
  where order_id = v_order.id;

  select jsonb_build_object(
    'recipientName', s.recipient_name,
    'phone', s.phone,
    'line1', s.line1,
    'line2', s.line2,
    'city', s.city,
    'state', s.state,
    'postalCode', s.postal_code,
    'countryCode', s.country_code
  ) into v_addr
  from public.order_address_snapshots s
  where s.order_id = v_order.id and s.address_type = 'shipping'
  limit 1;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', oi.id,
    'productId', oi.product_id,
    'variantId', oi.variant_id,
    'productName', oi.product_name_snapshot,
    'variantLabel', oi.variant_label_snapshot,
    'sku', oi.sku_snapshot,
    'hsnSacCode', oi.hsn_sac_snapshot,
    'gstRatePercent', oi.gst_rate_percent,
    'quantity', oi.quantity,
    'unitPrice', oi.unit_price_snapshot,
    'mrp', oi.mrp_snapshot,
    'lineTotal', oi.line_total
  ) order by oi.id), '[]'::jsonb) into v_items
  from public.order_items oi
  where oi.order_id = v_order.id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'componentCode', tl.component_code,
    'componentName', tl.component_name,
    'ratePercent', tl.rate_percent,
    'taxableAmount', tl.taxable_amount,
    'taxAmount', tl.tax_amount
  )), '[]'::jsonb) into v_tax_lines
  from public.order_tax_lines tl
  where tl.order_id = v_order.id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', ev.id,
    'fromStatus', ev.from_status,
    'toStatus', ev.to_status,
    'note', ev.note,
    'createdAt', ev.created_at
  ) order by ev.created_at desc), '[]'::jsonb) into v_events
  from public.order_events ev
  where ev.order_id = v_order.id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', sh.id,
    'carrierName', sh.carrier_name,
    'trackingNumber', sh.tracking_number,
    'trackingUrl', sh.tracking_url,
    'status', sh.status,
    'dispatchedAt', sh.dispatched_at,
    'deliveredAt', sh.delivered_at
  ) order by sh.created_at desc), '[]'::jsonb) into v_shipments
  from public.shipments sh
  where sh.order_id = v_order.id;

  return jsonb_build_object(
    'id', v_order.id,
    'orderNumber', v_order.order_number,
    'orderStatus', v_order.order_status,
    'paymentStatus', v_order.payment_status,
    'fulfilmentStatus', v_order.fulfilment_status,
    'paymentMethod', v_order.payment_method,
    'gstSupplyType', v_order.gst_supply_type,
    'taxPricingMode', v_order.tax_pricing_mode_snapshot,
    'subtotalAmount', v_order.subtotal_amount,
    'discountAmount', v_order.discount_amount,
    'shippingAmount', v_order.shipping_amount,
    'taxAmount', v_order.tax_amount,
    'totalAmount', v_order.total_amount,
    'currency', v_order.currency,
    'couponCode', v_order.coupon_code_snapshot,
    'invoiceNumber', coalesce(v_invoice.invoice_number, v_order.invoice_number),
    'invoiceAvailable', v_invoice.id is not null,
    'razorpayOrderId', v_order.razorpay_order_id,
    'razorpayPaymentId', v_order.razorpay_payment_id,
    'createdAt', v_order.created_at,
    'address', v_addr,
    'items', v_items,
    'taxLines', v_tax_lines,
    'events', v_events,
    'shipments', v_shipments
  );
end;
$$;

-- 15. PERMISSIONS & GRANTS
grant execute on function public.get_public_payment_config() to anon, authenticated;
grant execute on function public.preview_storefront_checkout(uuid, text) to authenticated;
grant execute on function public.create_checkout_order_for_payment(uuid, text, text) to authenticated;
grant execute on function public.create_cod_order(uuid, text, text) to authenticated;
grant execute on function public.get_customer_order_detail(text) to authenticated;
-- Restrict internal reservation/capture/invoice functions to service_role only:
revoke all on function public.release_expired_stock_reservations() from public, anon, authenticated;
grant execute on function public.release_expired_stock_reservations() to service_role;
revoke all on function public.finalize_verified_payment_capture(uuid, text, text, boolean, text, text) from public, anon, authenticated;
grant execute on function public.finalize_verified_payment_capture(uuid, text, text, boolean, text, text) to service_role;
revoke all on function public.create_order_invoice_snapshot(uuid) from public, anon, authenticated;
grant execute on function public.create_order_invoice_snapshot(uuid) to service_role;
