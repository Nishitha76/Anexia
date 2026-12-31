-- ============================================================================
-- ANEXIA — Consolidated Supabase PostgreSQL Database Setup (Phase 1)
-- ============================================================================
-- Target: Fresh Supabase PostgreSQL project (do NOT run destructive drops).
-- Currency default: INR (owner-approved initial default; configurable).
-- Tax/GST: Configurable tax profiles/components/rates ONLY; NO assumed GST rates.
-- Seeds: Configuration, permissions, role templates, and approved category labels ONLY.
--        Zero fake products, customers, orders, reviews, suppliers, stock, or revenue.
-- Rerun safety: Uses IF NOT EXISTS, guarded enum blocks, CREATE OR REPLACE, and
--               ON CONFLICT DO NOTHING for minimal configuration seeds.
-- ============================================================================

-- ============================================================================
-- SECTION 1: PREAMBLE, ASSUMPTIONS & EXTENSIONS
-- ============================================================================
create extension if not exists pgcrypto;

-- ============================================================================
-- SECTION 2: TYPES / ENUMS
-- ============================================================================
do $$
begin
  if not exists (select 1 from pg_type where typname = 'product_status') then
    create type public.product_status as enum ('draft', 'active', 'archived');
  end if;
  if not exists (select 1 from pg_type where typname = 'order_status') then
    create type public.order_status as enum (
      'pending_confirmation', 'confirmed', 'packed', 'shipped',
      'delivered', 'cancelled', 'refund_requested', 'refunded'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'payment_status') then
    create type public.payment_status as enum (
      'not_integrated', 'unverified', 'pending', 'paid_manual', 'refunded_internal'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'fulfilment_status') then
    create type public.fulfilment_status as enum (
      'unfulfilled', 'packed', 'in_transit', 'delivered', 'returned'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'inventory_movement_type') then
    create type public.inventory_movement_type as enum (
      'opening', 'receipt', 'sale_allocation', 'cancellation_restock',
      'return_restock', 'adjustment', 'damaged_writeoff'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'coupon_discount_type') then
    create type public.coupon_discount_type as enum ('fixed', 'percentage');
  end if;
  if not exists (select 1 from pg_type where typname = 'return_status') then
    create type public.return_status as enum (
      'requested', 'approved_internal', 'rejected', 'refund_pending_external', 'closed_internal'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'shipment_status') then
    create type public.shipment_status as enum (
      'pending', 'dispatched', 'in_transit', 'out_for_delivery', 'delivered', 'exception', 'returned'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'review_status') then
    create type public.review_status as enum ('pending', 'approved', 'rejected');
  end if;
  if not exists (select 1 from pg_type where typname = 'content_status') then
    create type public.content_status as enum ('draft', 'published', 'archived');
  end if;
  if not exists (select 1 from pg_type where typname = 'support_status') then
    create type public.support_status as enum ('open', 'in_progress', 'resolved', 'closed');
  end if;
  if not exists (select 1 from pg_type where typname = 'banner_slot') then
    create type public.banner_slot as enum ('announcement', 'hero', 'editorial_story', 'ingredient_spotlight');
  end if;
  if not exists (select 1 from pg_type where typname = 'notification_severity') then
    create type public.notification_severity as enum ('info', 'warning', 'critical');
  end if;
end
$$;

-- ============================================================================
-- SECTION 3: TIMESTAMP / UPDATE HELPERS
-- ============================================================================
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- ============================================================================
-- SECTION 4: ADMIN PROFILES, ROLES, PERMISSIONS & ASSIGNMENTS
-- ============================================================================
create table if not exists public.admin_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  display_name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.admin_roles (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  name text not null,
  description text not null default '',
  is_system boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.admin_permissions (
  key text primary key,
  module text not null,
  description text not null default ''
);

create table if not exists public.admin_role_permissions (
  role_id uuid not null references public.admin_roles(id) on delete cascade,
  permission_key text not null references public.admin_permissions(key) on delete cascade,
  primary key (role_id, permission_key)
);

create table if not exists public.admin_user_roles (
  user_id uuid not null references public.admin_profiles(user_id) on delete cascade,
  role_id uuid not null references public.admin_roles(id) on delete cascade,
  assigned_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, role_id)
);

-- ============================================================================
-- SECTION 5: STORE / BUSINESS SETTINGS
-- ============================================================================
create table if not exists public.store_settings (
  id integer primary key default 1 check (id = 1),
  store_name text not null default 'ANEXIA',
  legal_business_name text not null default 'Pending owner confirmation',
  support_email text not null default '',
  support_phone text not null default '',
  business_address jsonb not null default '{}'::jsonb,
  default_currency char(3) not null default 'INR',
  locale text not null default 'en-IN',
  timezone text not null default 'Asia/Kolkata',
  brand_logo_path text not null default '',
  seo_default_title text not null default 'ANEXIA — Skincare & Beauty',
  seo_default_description text not null default 'Single-brand skincare and beauty house in India.',
  setup_status_note text not null default 'Legal entity, GST registration, and support contact pending confirmation.',
  updated_at timestamptz not null default timezone('utc', now())
);

-- ============================================================================
-- SECTION 6: BRANDS, CATEGORIES, PRODUCTS, ATTRIBUTES, VARIANTS & IMAGES
-- ============================================================================
create table if not exists public.brands (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null unique,
  description text not null default '',
  logo_storage_path text not null default '',
  is_store_brand boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.categories(id) on delete restrict,
  slug text not null unique,
  name text not null,
  description text not null default '',
  image_storage_path text not null default '',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint chk_category_no_self_parent check (parent_id is null or parent_id <> id)
);

create table if not exists public.tax_profiles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  hsn_sac_code text not null default '',
  description text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.brands(id) on delete restrict,
  category_id uuid not null references public.categories(id) on delete restrict,
  tax_profile_id uuid references public.tax_profiles(id) on delete set null,
  slug text not null unique,
  name text not null,
  short_description text not null default '',
  description text not null default '',
  status public.product_status not null default 'draft',
  ingredients_full text not null default '',
  directions_for_use text not null default '',
  intended_use text not null default '',
  skin_type_notes text not null default '',
  warnings text not null default '',
  storage_instructions text not null default '',
  is_featured boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.product_attributes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.product_attribute_values (
  id uuid primary key default gen_random_uuid(),
  attribute_id uuid not null references public.product_attributes(id) on delete cascade,
  value text not null,
  swatch_hex text,
  unique (attribute_id, value)
);

create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  sku text not null unique,
  barcode text unique,
  label text not null,
  size_or_volume text not null default '',
  shade_or_finish text not null default '',
  currency char(3) not null default 'INR',
  base_price numeric(12,2) not null check (base_price >= 0),
  mrp numeric(12,2) check (mrp is null or mrp >= base_price),
  sale_price numeric(12,2) check (sale_price is null or (sale_price >= 0 and sale_price <= base_price)),
  sale_starts_at timestamptz,
  sale_ends_at timestamptz,
  weight_grams integer not null default 0 check (weight_grams >= 0),
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint chk_sale_window check (sale_ends_at is null or sale_starts_at is null or sale_ends_at > sale_starts_at)
);

create table if not exists public.product_variant_attribute_values (
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  attribute_value_id uuid not null references public.product_attribute_values(id) on delete cascade,
  primary key (variant_id, attribute_value_id)
);

create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete set null,
  storage_bucket text not null default 'product-media',
  storage_path text not null,
  alt_text text not null default '',
  sort_order integer not null default 0,
  is_primary boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- ============================================================================
-- SECTION 7: SUPPLIERS / DEALERS & PRODUCT-SUPPLIER LINKS
-- ============================================================================
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_name text not null,
  contact_name text not null default '',
  phone text not null default '',
  email text not null default '',
  address text not null default '',
  tax_identifier text not null default '',
  notes text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.product_suppliers (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  supplier_sku text not null default '',
  last_unit_cost numeric(12,2) check (last_unit_cost is null or last_unit_cost >= 0),
  currency char(3) not null default 'INR',
  is_primary boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (product_id, supplier_id)
);

-- ============================================================================
-- SECTION 8: INVENTORY LOCATIONS, STOCK BALANCES & MOVEMENT LEDGER
-- ============================================================================
create table if not exists public.inventory_locations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.inventory_stock (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  location_id uuid not null references public.inventory_locations(id) on delete restrict,
  quantity_on_hand integer not null default 0 check (quantity_on_hand >= 0),
  quantity_reserved integer not null default 0 check (quantity_reserved >= 0),
  low_stock_threshold integer check (low_stock_threshold is null or low_stock_threshold >= 0),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (variant_id, location_id)
);

create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  location_id uuid not null references public.inventory_locations(id) on delete restrict,
  supplier_id uuid references public.suppliers(id) on delete set null,
  unit_cost_snapshot numeric(12,2) check (unit_cost_snapshot is null or unit_cost_snapshot >= 0),
  movement_type public.inventory_movement_type not null,
  quantity_delta integer not null check (quantity_delta <> 0),
  balance_before integer not null check (balance_before >= 0),
  balance_after integer not null check (balance_after >= 0),
  reference_type text not null default '',
  reference_id text not null default '',
  notes text not null default '',
  actor_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

-- ============================================================================
-- SECTION 9: TAX COMPONENTS, EFFECTIVE-DATED TAX RATES & INVOICE SETTINGS
-- ============================================================================
create table if not exists public.tax_components (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.tax_rates (
  id uuid primary key default gen_random_uuid(),
  tax_profile_id uuid not null references public.tax_profiles(id) on delete cascade,
  tax_component_id uuid not null references public.tax_components(id) on delete restrict,
  rate_percent numeric(6,4) not null check (rate_percent >= 0 and rate_percent <= 100),
  effective_from date not null,
  effective_to date,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint chk_tax_effective_window check (effective_to is null or effective_to >= effective_from)
);

create table if not exists public.invoice_settings (
  id integer primary key default 1 check (id = 1),
  gst_registration_status text not null default 'pending_verification',
  gstin text not null default '',
  legal_entity_name text not null default '',
  registered_state text not null default '',
  invoice_prefix text not null default 'ALR-INV-',
  next_sequence_number integer not null default 1 check (next_sequence_number >= 1),
  footer_note text not null default 'Pending verified Indian GST/invoice rules.',
  updated_at timestamptz not null default timezone('utc', now())
);

-- ============================================================================
-- SECTION 10: COUPONS / PROMOTIONS & REDEMPTIONS
-- ============================================================================
create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  description text not null default '',
  discount_type public.coupon_discount_type not null,
  discount_value numeric(12,2) not null check (discount_value > 0),
  currency char(3) not null default 'INR',
  min_order_amount numeric(12,2) not null default 0 check (min_order_amount >= 0),
  max_discount_amount numeric(12,2) check (max_discount_amount is null or max_discount_amount > 0),
  usage_limit integer check (usage_limit is null or usage_limit > 0),
  per_customer_limit integer check (per_customer_limit is null or per_customer_limit > 0),
  used_count integer not null default 0 check (used_count >= 0),
  first_order_only boolean not null default false,
  is_stackable boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint chk_coupon_window check (ends_at is null or starts_at is null or ends_at > starts_at)
);

create table if not exists public.coupon_rules (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons(id) on delete cascade,
  target_type text not null check (target_type in ('product', 'category')),
  target_id uuid not null
);

-- ============================================================================
-- SECTION 11: CUSTOMER PROFILES & ADDRESSES
-- ============================================================================
create table if not exists public.customer_profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  email text not null unique,
  full_name text not null default '',
  phone text not null default '',
  is_guest_only boolean not null default false,
  is_archived boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customer_profiles(id) on delete cascade,
  label text not null default 'Default',
  recipient_name text not null,
  phone text not null default '',
  line1 text not null,
  line2 text not null default '',
  city text not null,
  state text not null,
  postal_code text not null,
  country_code char(2) not null default 'IN',
  is_default boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- ============================================================================
-- SECTION 12: ORDERS, SNAPSHOTS, ITEMS, TAX LINES & EVENTS
-- ============================================================================
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  customer_id uuid references public.customer_profiles(id) on delete restrict,
  customer_email_snapshot text not null,
  customer_name_snapshot text not null,
  customer_phone_snapshot text not null default '',
  currency char(3) not null default 'INR',
  order_status public.order_status not null default 'pending_confirmation',
  payment_status public.payment_status not null default 'not_integrated',
  fulfilment_status public.fulfilment_status not null default 'unfulfilled',
  subtotal_amount numeric(12,2) not null check (subtotal_amount >= 0),
  discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  shipping_amount numeric(12,2) not null default 0 check (shipping_amount >= 0),
  tax_amount numeric(12,2) not null default 0 check (tax_amount >= 0),
  total_amount numeric(12,2) not null check (total_amount >= 0),
  coupon_code_snapshot text,
  invoice_number text unique,
  business_snapshot jsonb not null default '{}'::jsonb,
  admin_notes text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.order_address_snapshots (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  address_type text not null check (address_type in ('shipping', 'billing')),
  recipient_name text not null,
  phone text not null default '',
  line1 text not null,
  line2 text not null default '',
  city text not null,
  state text not null,
  postal_code text not null,
  country_code char(2) not null default 'IN',
  unique (order_id, address_type)
);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  product_id uuid references public.products(id) on delete set null,
  variant_id uuid references public.product_variants(id) on delete set null,
  product_name_snapshot text not null,
  variant_label_snapshot text not null,
  sku_snapshot text not null,
  quantity integer not null check (quantity > 0),
  unit_price_snapshot numeric(12,2) not null check (unit_price_snapshot >= 0),
  mrp_snapshot numeric(12,2) check (mrp_snapshot is null or mrp_snapshot >= 0),
  discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  tax_amount numeric(12,2) not null default 0 check (tax_amount >= 0),
  line_total numeric(12,2) not null check (line_total >= 0)
);

create table if not exists public.order_tax_lines (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  order_item_id uuid references public.order_items(id) on delete restrict,
  component_code text not null,
  component_name text not null,
  rate_percent numeric(6,4) not null check (rate_percent >= 0),
  taxable_amount numeric(12,2) not null check (taxable_amount >= 0),
  tax_amount numeric(12,2) not null check (tax_amount >= 0)
);

create table if not exists public.order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  from_status public.order_status,
  to_status public.order_status not null,
  note text not null default '',
  actor_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons(id) on delete restrict,
  order_id uuid not null references public.orders(id) on delete restrict,
  customer_id uuid references public.customer_profiles(id) on delete set null,
  discount_applied numeric(12,2) not null check (discount_applied >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  unique (coupon_id, order_id)
);

-- ============================================================================
-- SECTION 13: RETURNS & REFUND REQUESTS
-- ============================================================================
create table if not exists public.return_requests (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  customer_id uuid references public.customer_profiles(id) on delete set null,
  reason text not null,
  status public.return_status not null default 'requested',
  requested_refund_amount numeric(12,2) not null default 0 check (requested_refund_amount >= 0),
  approved_refund_amount numeric(12,2) check (approved_refund_amount is null or approved_refund_amount >= 0),
  external_refund_status text not null default 'not_integrated',
  admin_decision_note text not null default '',
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.return_request_items (
  id uuid primary key default gen_random_uuid(),
  return_request_id uuid not null references public.return_requests(id) on delete cascade,
  order_item_id uuid not null references public.order_items(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  condition_note text not null default ''
);

-- ============================================================================
-- SECTION 14: SHIPPING ZONES, RULES, SHIPMENTS & TRACKING EVENTS
-- ============================================================================
create table if not exists public.shipping_zones (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  country_code char(2) not null default 'IN',
  states text[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.shipping_rules (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references public.shipping_zones(id) on delete cascade,
  name text not null,
  currency char(3) not null default 'INR',
  flat_rate numeric(12,2) not null default 0 check (flat_rate >= 0),
  free_shipping_threshold numeric(12,2) check (free_shipping_threshold is null or free_shipping_threshold >= 0),
  handling_note text not null default 'Provider undecided; manual configuration only.',
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.shipments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  carrier_name text not null default '',
  tracking_number text not null default '',
  tracking_url text not null default '',
  status public.shipment_status not null default 'pending',
  dispatched_at timestamptz,
  delivered_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.shipment_events (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references public.shipments(id) on delete cascade,
  status public.shipment_status not null,
  location text not null default '',
  description text not null default '',
  occurred_at timestamptz not null default timezone('utc', now()),
  actor_user_id uuid references auth.users(id) on delete set null
);

-- ============================================================================
-- SECTION 15: HOMEPAGE BANNERS & BLOG / CONTENT POSTS
-- ============================================================================
create table if not exists public.homepage_banners (
  id uuid primary key default gen_random_uuid(),
  slot public.banner_slot not null,
  title text not null,
  subtitle text not null default '',
  cta_label text not null default '',
  cta_url text not null default '',
  image_storage_path text not null default '',
  image_alt text not null default '',
  sort_order integer not null default 0,
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.content_posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  excerpt text not null default '',
  body_markdown text not null default '',
  cover_image_path text not null default '',
  cover_image_alt text not null default '',
  category_label text not null default 'Journal',
  author_name text not null default 'ANEXIA Editorial',
  status public.content_status not null default 'draft',
  published_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- ============================================================================
-- SECTION 16: PRODUCT REVIEWS & SUPPORT ENQUIRIES
-- ============================================================================
create table if not exists public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  customer_id uuid references public.customer_profiles(id) on delete set null,
  author_name text not null,
  rating integer not null check (rating between 1 and 5),
  title text not null default '',
  body text not null,
  is_verified_purchase boolean not null default false,
  moderation_status public.review_status not null default 'pending',
  moderated_by uuid references auth.users(id) on delete set null,
  moderated_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.support_enquiries (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customer_profiles(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  customer_name text not null,
  customer_email text not null,
  customer_phone text not null default '',
  subject text not null,
  message text not null,
  status public.support_status not null default 'open',
  internal_note text not null default '',
  assigned_to uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- ============================================================================
-- SECTION 17: ADMIN NOTIFICATIONS & IMMUTABLE AUDIT LOGS
-- ============================================================================
create table if not exists public.admin_notifications (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  message text not null,
  severity public.notification_severity not null default 'info',
  entity_type text not null default '',
  entity_id text not null default '',
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.admin_notification_reads (
  notification_id uuid not null references public.admin_notifications(id) on delete cascade,
  user_id uuid not null references public.admin_profiles(user_id) on delete cascade,
  read_at timestamptz not null default timezone('utc', now()),
  primary key (notification_id, user_id)
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_email text not null,
  action text not null,
  entity_type text not null,
  entity_id text not null,
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

-- ============================================================================
-- SECTION 18: INDEXES & UNIQUENESS CONSTRAINTS
-- ============================================================================
create index if not exists idx_categories_parent on public.categories (parent_id);
create index if not exists idx_products_category on public.products (category_id);
create index if not exists idx_products_brand on public.products (brand_id);
create index if not exists idx_products_status on public.products (status);
create index if not exists idx_variants_product on public.product_variants (product_id);
create unique index if not exists uq_product_single_primary_image
  on public.product_images (product_id) where (is_primary = true);
create index if not exists idx_inventory_movements_variant_time
  on public.inventory_movements (variant_id, created_at desc);
create index if not exists idx_tax_rates_profile on public.tax_rates (tax_profile_id, effective_from desc);
create index if not exists idx_orders_created_at on public.orders (created_at desc);
create index if not exists idx_orders_status on public.orders (order_status);
create index if not exists idx_orders_customer on public.orders (customer_id);
create index if not exists idx_order_items_order on public.order_items (order_id);
create index if not exists idx_returns_order on public.return_requests (order_id);
create index if not exists idx_shipments_order on public.shipments (order_id);
create index if not exists idx_reviews_product_status on public.product_reviews (product_id, moderation_status);
create index if not exists idx_support_status on public.support_enquiries (status, created_at desc);
create index if not exists idx_audit_logs_created_at on public.audit_logs (created_at desc);
create index if not exists idx_audit_logs_entity on public.audit_logs (entity_type, entity_id);

-- ============================================================================
-- SECTION 19: FUNCTIONS, SECURITY HELPERS & TRIGGERS
-- ============================================================================
-- Attach updated_at trigger across all mutable tables
do $$
declare
  t text;
  mutable_tables text[] := array[
    'admin_profiles', 'admin_roles', 'store_settings', 'brands', 'categories',
    'tax_profiles', 'products', 'product_variants', 'product_images',
    'suppliers', 'product_suppliers', 'inventory_locations', 'inventory_stock',
    'tax_rates', 'invoice_settings', 'coupons', 'customer_profiles',
    'customer_addresses', 'orders', 'return_requests', 'shipping_zones',
    'shipping_rules', 'shipments', 'homepage_banners', 'content_posts',
    'product_reviews', 'support_enquiries'
  ];
begin
  foreach t in array mutable_tables loop
    execute format('drop trigger if exists trg_%I_updated_at on public.%I;', t, t);
    execute format(
      'create trigger trg_%I_updated_at before update on public.%I for each row execute function public.set_updated_at();',
      t, t
    );
  end loop;
end
$$;

-- Prevent circular category parent chains
create or replace function public.prevent_category_cycle()
returns trigger
language plpgsql
as $$
declare
  v_curr uuid;
begin
  if new.parent_id is null then
    return new;
  end if;
  v_curr := new.parent_id;
  while v_curr is not null loop
    if v_curr = new.id then
      raise exception 'Circular category hierarchy detected';
    end if;
    select parent_id into v_curr from public.categories where id = v_curr;
  end loop;
  return new;
end;
$$;

drop trigger if exists trg_categories_no_cycle on public.categories;
create trigger trg_categories_no_cycle
before insert or update of parent_id on public.categories
for each row execute function public.prevent_category_cycle();

-- SECURITY DEFINER helpers (non-recursive RLS; search_path locked to public)
create or replace function public.is_active_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_profiles ap
    where ap.user_id = auth.uid()
      and ap.is_active = true
  );
$$;

create or replace function public.has_admin_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_profiles ap
    join public.admin_user_roles ur on ur.user_id = ap.user_id
    join public.admin_roles r on r.id = ur.role_id
    join public.admin_role_permissions rp on rp.role_id = r.id
    where ap.user_id = auth.uid()
      and ap.is_active = true
      and (r.key = 'owner_admin' or rp.permission_key = p_permission)
  );
$$;

revoke all on function public.is_active_admin() from public;
grant execute on function public.is_active_admin() to authenticated;
revoke all on function public.has_admin_permission(text) from public;
grant execute on function public.has_admin_permission(text) to authenticated;

-- Trusted owner bootstrap function (executable only via SQL Editor / service_role)
create or replace function public.bootstrap_owner_admin(
  p_user_id uuid,
  p_email text,
  p_display_name text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role_id uuid;
begin
  select id into v_role_id from public.admin_roles where key = 'owner_admin';
  if v_role_id is null then
    raise exception 'owner_admin role not seeded';
  end if;

  insert into public.admin_profiles (user_id, email, display_name, is_active)
  values (p_user_id, lower(trim(p_email)), trim(p_display_name), true)
  on conflict (user_id) do update
    set email = excluded.email,
        display_name = excluded.display_name,
        is_active = true;

  insert into public.admin_user_roles (user_id, role_id, assigned_by)
  values (p_user_id, v_role_id, p_user_id)
  on conflict (user_id, role_id) do nothing;

  insert into public.audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, summary)
  values (
    p_user_id,
    lower(trim(p_email)),
    'admin.bootstrap_owner',
    'admin_profile',
    p_user_id::text,
    format('Bootstrapped owner_admin %s', lower(trim(p_email)))
  );
end;
$$;

revoke all on function public.bootstrap_owner_admin(uuid, text, text) from public, anon, authenticated;

-- Atomic concurrency-safe stock adjustment RPC
create or replace function public.adjust_inventory_stock(
  p_variant_id uuid,
  p_location_id uuid,
  p_quantity_delta integer,
  p_movement_type public.inventory_movement_type,
  p_supplier_id uuid default null,
  p_unit_cost numeric default null,
  p_notes text default ''
)
returns public.inventory_movements
language plpgsql
security definer
set search_path = public
as $$
declare
  v_before integer := 0;
  v_after integer;
  v_sku text;
  v_threshold integer;
  v_actor_email text;
  v_movement public.inventory_movements;
begin
  if not public.has_admin_permission('inventory.adjust') then
    raise exception 'Forbidden: inventory.adjust permission required';
  end if;

  if p_quantity_delta = 0 then
    raise exception 'Quantity delta cannot be zero';
  end if;

  select sku into v_sku from public.product_variants where id = p_variant_id;
  if not found then
    raise exception 'Variant % not found', p_variant_id;
  end if;

  insert into public.inventory_stock (variant_id, location_id, quantity_on_hand)
  values (p_variant_id, p_location_id, 0)
  on conflict (variant_id, location_id) do nothing;

  select quantity_on_hand, low_stock_threshold
    into v_before, v_threshold
    from public.inventory_stock
   where variant_id = p_variant_id and location_id = p_location_id
   for update;

  v_after := v_before + p_quantity_delta;
  if v_after < 0 then
    raise exception 'Negative stock disallowed for SKU % (current: %, delta: %)', v_sku, v_before, p_quantity_delta;
  end if;

  update public.inventory_stock
     set quantity_on_hand = v_after
   where variant_id = p_variant_id and location_id = p_location_id;

  insert into public.inventory_movements (
    variant_id, location_id, supplier_id, unit_cost_snapshot, movement_type,
    quantity_delta, balance_before, balance_after, reference_type, notes, actor_user_id
  )
  values (
    p_variant_id, p_location_id, p_supplier_id, p_unit_cost, p_movement_type,
    p_quantity_delta, v_before, v_after, 'manual_admin', coalesce(p_notes, ''), auth.uid()
  )
  returning * into v_movement;

  select coalesce(email, 'admin') into v_actor_email
    from public.admin_profiles where user_id = auth.uid();

  insert into public.audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, summary, metadata)
  values (
    auth.uid(),
    coalesce(v_actor_email, 'admin'),
    'inventory.adjust',
    'product_variant',
    p_variant_id::text,
    format('Adjusted %s stock by %s (%s -> %s)', v_sku, p_quantity_delta, v_before, v_after),
    jsonb_build_object('sku', v_sku, 'delta', p_quantity_delta, 'movement_type', p_movement_type)
  );

  if v_threshold is not null and v_after <= v_threshold then
    insert into public.admin_notifications (title, message, severity, entity_type, entity_id)
    values (
      format('Low stock alert: %s', v_sku),
      format('SKU %s balance is %s (threshold: %s).', v_sku, v_after, v_threshold),
      'warning',
      'product_variant',
      p_variant_id::text
    );
  end if;

  return v_movement;
end;
$$;

revoke all on function public.adjust_inventory_stock(uuid, uuid, integer, public.inventory_movement_type, uuid, numeric, text) from public;
grant execute on function public.adjust_inventory_stock(uuid, uuid, integer, public.inventory_movement_type, uuid, numeric, text) to authenticated;

-- Atomic order status transition RPC
create or replace function public.transition_order_status(
  p_order_id uuid,
  p_next_status public.order_status,
  p_note text default ''
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
  v_prev public.order_status;
  v_allowed boolean := false;
  v_next_fulfilment public.fulfilment_status;
  v_actor_email text;
begin
  if not public.has_admin_permission('orders.manage') then
    raise exception 'Forbidden: orders.manage permission required';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order % not found', p_order_id;
  end if;

  v_prev := v_order.order_status;
  v_allowed := case v_prev
    when 'pending_confirmation' then p_next_status in ('confirmed', 'cancelled')
    when 'confirmed' then p_next_status in ('packed', 'cancelled')
    when 'packed' then p_next_status in ('shipped', 'cancelled')
    when 'shipped' then p_next_status in ('delivered', 'refund_requested')
    when 'delivered' then p_next_status in ('refund_requested')
    when 'refund_requested' then p_next_status in ('refunded', 'delivered')
    else false
  end;

  if not v_allowed then
    raise exception 'Invalid order transition from % to %', v_prev, p_next_status;
  end if;

  v_next_fulfilment := case p_next_status
    when 'packed' then 'packed'::public.fulfilment_status
    when 'shipped' then 'in_transit'::public.fulfilment_status
    when 'delivered' then 'delivered'::public.fulfilment_status
    when 'refunded' then 'returned'::public.fulfilment_status
    else v_order.fulfilment_status
  end;

  update public.orders
     set order_status = p_next_status,
         fulfilment_status = v_next_fulfilment,
         admin_notes = case when coalesce(p_note, '') <> '' then p_note else admin_notes end
   where id = p_order_id
   returning * into v_order;

  insert into public.order_events (order_id, from_status, to_status, note, actor_user_id)
  values (p_order_id, v_prev, p_next_status, coalesce(p_note, ''), auth.uid());

  select coalesce(email, 'admin') into v_actor_email
    from public.admin_profiles where user_id = auth.uid();

  insert into public.audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, summary)
  values (
    auth.uid(),
    coalesce(v_actor_email, 'admin'),
    'order.transition',
    'order',
    p_order_id::text,
    format('Order %s moved %s -> %s', v_order.order_number, v_prev, p_next_status)
  );

  return v_order;
end;
$$;

revoke all on function public.transition_order_status(uuid, public.order_status, text) from public;
grant execute on function public.transition_order_status(uuid, public.order_status, text) to authenticated;

-- Trusted coupon validation helper
create or replace function public.validate_coupon_code(p_code text, p_subtotal numeric)
returns table (
  valid boolean,
  coupon_id uuid,
  discount_amount numeric(12,2),
  reason text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coupon public.coupons;
  v_discount numeric(12,2) := 0;
begin
  if not public.is_active_admin() then
    raise exception 'Unauthorized';
  end if;

  select * into v_coupon
    from public.coupons
   where upper(code) = upper(trim(p_code)) and is_active = true;

  if not found then
    return query select false, null::uuid, 0::numeric(12,2), 'Coupon not found or inactive';
    return;
  end if;
  if v_coupon.starts_at is not null and timezone('utc', now()) < v_coupon.starts_at then
    return query select false, v_coupon.id, 0::numeric(12,2), 'Coupon not active yet';
    return;
  end if;
  if v_coupon.ends_at is not null and timezone('utc', now()) > v_coupon.ends_at then
    return query select false, v_coupon.id, 0::numeric(12,2), 'Coupon expired';
    return;
  end if;
  if v_coupon.usage_limit is not null and v_coupon.used_count >= v_coupon.usage_limit then
    return query select false, v_coupon.id, 0::numeric(12,2), 'Usage limit reached';
    return;
  end if;
  if p_subtotal < v_coupon.min_order_amount then
    return query select false, v_coupon.id, 0::numeric(12,2), 'Minimum order amount not met';
    return;
  end if;

  if v_coupon.discount_type = 'percentage' then
    v_discount := round((p_subtotal * v_coupon.discount_value) / 100.0, 2);
    if v_coupon.max_discount_amount is not null then
      v_discount := least(v_discount, v_coupon.max_discount_amount);
    end if;
  else
    v_discount := v_coupon.discount_value;
  end if;

  v_discount := least(v_discount, p_subtotal);
  return query select true, v_coupon.id, v_discount, 'Coupon valid';
end;
$$;

revoke all on function public.validate_coupon_code(text, numeric) from public;
grant execute on function public.validate_coupon_code(text, numeric) to authenticated;

-- ============================================================================
-- SECTION 20: RLS ENABLEMENT & POLICIES (EVERY CLIENT-EXPOSED TABLE)
-- ============================================================================
do $$
declare
  t text;
  all_tables text[] := array[
    'admin_profiles', 'admin_roles', 'admin_permissions', 'admin_role_permissions', 'admin_user_roles',
    'store_settings', 'brands', 'categories', 'tax_profiles', 'products', 'product_attributes',
    'product_attribute_values', 'product_variants', 'product_variant_attribute_values', 'product_images',
    'suppliers', 'product_suppliers', 'inventory_locations', 'inventory_stock', 'inventory_movements',
    'tax_components', 'tax_rates', 'invoice_settings', 'coupons', 'coupon_rules', 'coupon_redemptions',
    'customer_profiles', 'customer_addresses', 'orders', 'order_address_snapshots', 'order_items',
    'order_tax_lines', 'order_events', 'return_requests', 'return_request_items',
    'shipping_zones', 'shipping_rules', 'shipments', 'shipment_events',
    'homepage_banners', 'content_posts', 'product_reviews', 'support_enquiries',
    'admin_notifications', 'admin_notification_reads', 'audit_logs'
  ];
begin
  foreach t in array all_tables loop
    execute format('alter table public.%I enable row level security;', t);
  end loop;
end
$$;

-- Identity & RBAC policies (prevent self-escalation)
drop policy if exists "Admins read own profile or staff managers read all" on public.admin_profiles;
create policy "Admins read own profile or staff managers read all" on public.admin_profiles
  for select to authenticated
  using (user_id = auth.uid() or public.has_admin_permission('staff.manage'));

drop policy if exists "Only staff managers manage admin profiles" on public.admin_profiles;
create policy "Only staff managers manage admin profiles" on public.admin_profiles
  for all to authenticated
  using (public.has_admin_permission('staff.manage'))
  with check (public.has_admin_permission('staff.manage'));

drop policy if exists "Active admins read roles and permissions" on public.admin_roles;
create policy "Active admins read roles and permissions" on public.admin_roles
  for select to authenticated using (public.is_active_admin());
drop policy if exists "Staff managers manage roles" on public.admin_roles;
create policy "Staff managers manage roles" on public.admin_roles
  for all to authenticated
  using (public.has_admin_permission('staff.manage'))
  with check (public.has_admin_permission('staff.manage'));

drop policy if exists "Active admins read permission catalog" on public.admin_permissions;
create policy "Active admins read permission catalog" on public.admin_permissions
  for select to authenticated using (public.is_active_admin());

drop policy if exists "Active admins read role permissions" on public.admin_role_permissions;
create policy "Active admins read role permissions" on public.admin_role_permissions
  for select to authenticated using (public.is_active_admin());
drop policy if exists "Staff managers edit role permissions" on public.admin_role_permissions;
create policy "Staff managers edit role permissions" on public.admin_role_permissions
  for all to authenticated
  using (public.has_admin_permission('staff.manage'))
  with check (public.has_admin_permission('staff.manage'));

drop policy if exists "Admins read own role assignments or staff managers read all" on public.admin_user_roles;
create policy "Admins read own role assignments or staff managers read all" on public.admin_user_roles
  for select to authenticated
  using (user_id = auth.uid() or public.has_admin_permission('staff.manage'));
drop policy if exists "Staff managers assign roles" on public.admin_user_roles;
create policy "Staff managers assign roles" on public.admin_user_roles
  for all to authenticated
  using (public.has_admin_permission('staff.manage'))
  with check (public.has_admin_permission('staff.manage'));

-- Store settings
drop policy if exists "Active admins read store settings" on public.store_settings;
create policy "Active admins read store settings" on public.store_settings
  for select to authenticated using (public.is_active_admin());
drop policy if exists "Settings managers update store settings" on public.store_settings;
create policy "Settings managers update store settings" on public.store_settings
  for update to authenticated
  using (public.has_admin_permission('settings.manage'))
  with check (public.has_admin_permission('settings.manage'));

-- Catalogue tables
drop policy if exists "Active admins read catalogue" on public.brands;
create policy "Active admins read catalogue" on public.brands
  for select to authenticated using (public.is_active_admin());
drop policy if exists "Catalogue managers manage brands" on public.brands;
create policy "Catalogue managers manage brands" on public.brands
  for all to authenticated
  using (public.has_admin_permission('catalogue.manage'))
  with check (public.has_admin_permission('catalogue.manage'));

drop policy if exists "Active admins read categories" on public.categories;
create policy "Active admins read categories" on public.categories
  for select to authenticated using (public.is_active_admin());
drop policy if exists "Catalogue managers manage categories" on public.categories;
create policy "Catalogue managers manage categories" on public.categories
  for all to authenticated
  using (public.has_admin_permission('catalogue.manage'))
  with check (public.has_admin_permission('catalogue.manage'));

drop policy if exists "Active admins read products" on public.products;
create policy "Active admins read products" on public.products
  for select to authenticated using (public.is_active_admin());
drop policy if exists "Catalogue managers manage products" on public.products;
create policy "Catalogue managers manage products" on public.products
  for all to authenticated
  using (public.has_admin_permission('catalogue.manage'))
  with check (public.has_admin_permission('catalogue.manage'));

drop policy if exists "Active admins read attributes" on public.product_attributes;
create policy "Active admins read attributes" on public.product_attributes
  for select to authenticated using (public.is_active_admin());
drop policy if exists "Catalogue managers manage attributes" on public.product_attributes;
create policy "Catalogue managers manage attributes" on public.product_attributes
  for all to authenticated
  using (public.has_admin_permission('catalogue.manage'))
  with check (public.has_admin_permission('catalogue.manage'));

drop policy if exists "Active admins read attribute values" on public.product_attribute_values;
create policy "Active admins read attribute values" on public.product_attribute_values
  for select to authenticated using (public.is_active_admin());
drop policy if exists "Catalogue managers manage attribute values" on public.product_attribute_values;
create policy "Catalogue managers manage attribute values" on public.product_attribute_values
  for all to authenticated
  using (public.has_admin_permission('catalogue.manage'))
  with check (public.has_admin_permission('catalogue.manage'));

drop policy if exists "Active admins read variants" on public.product_variants;
create policy "Active admins read variants" on public.product_variants
  for select to authenticated using (public.is_active_admin());
drop policy if exists "Catalogue managers manage variants" on public.product_variants;
create policy "Catalogue managers manage variants" on public.product_variants
  for all to authenticated
  using (public.has_admin_permission('catalogue.manage'))
  with check (public.has_admin_permission('catalogue.manage'));

drop policy if exists "Active admins read variant attr values" on public.product_variant_attribute_values;
create policy "Active admins read variant attr values" on public.product_variant_attribute_values
  for select to authenticated using (public.is_active_admin());
drop policy if exists "Catalogue managers manage variant attr values" on public.product_variant_attribute_values;
create policy "Catalogue managers manage variant attr values" on public.product_variant_attribute_values
  for all to authenticated
  using (public.has_admin_permission('catalogue.manage'))
  with check (public.has_admin_permission('catalogue.manage'));

drop policy if exists "Active admins read product images" on public.product_images;
create policy "Active admins read product images" on public.product_images
  for select to authenticated using (public.is_active_admin());
drop policy if exists "Catalogue managers manage product images" on public.product_images;
create policy "Catalogue managers manage product images" on public.product_images
  for all to authenticated
  using (public.has_admin_permission('catalogue.manage'))
  with check (public.has_admin_permission('catalogue.manage'));

-- Suppliers & Inventory (movements append-only; stock updates restricted to RPC/inventory permission)
drop policy if exists "Inventory/catalogue read suppliers" on public.suppliers;
create policy "Inventory/catalogue read suppliers" on public.suppliers
  for select to authenticated
  using (public.has_admin_permission('inventory.view') or public.has_admin_permission('catalogue.manage'));
drop policy if exists "Inventory managers manage suppliers" on public.suppliers;
create policy "Inventory managers manage suppliers" on public.suppliers
  for all to authenticated
  using (public.has_admin_permission('inventory.adjust'))
  with check (public.has_admin_permission('inventory.adjust'));

drop policy if exists "Inventory/catalogue read product suppliers" on public.product_suppliers;
create policy "Inventory/catalogue read product suppliers" on public.product_suppliers
  for select to authenticated
  using (public.has_admin_permission('inventory.view') or public.has_admin_permission('catalogue.manage'));
drop policy if exists "Inventory/catalogue manage product suppliers" on public.product_suppliers;
create policy "Inventory/catalogue manage product suppliers" on public.product_suppliers
  for all to authenticated
  using (public.has_admin_permission('inventory.adjust') or public.has_admin_permission('catalogue.manage'))
  with check (public.has_admin_permission('inventory.adjust') or public.has_admin_permission('catalogue.manage'));

drop policy if exists "Active admins read inventory locations" on public.inventory_locations;
create policy "Active admins read inventory locations" on public.inventory_locations
  for select to authenticated using (public.is_active_admin());
drop policy if exists "Settings managers manage inventory locations" on public.inventory_locations;
create policy "Settings managers manage inventory locations" on public.inventory_locations
  for all to authenticated
  using (public.has_admin_permission('settings.manage'))
  with check (public.has_admin_permission('settings.manage'));

drop policy if exists "Inventory viewers read stock" on public.inventory_stock;
create policy "Inventory viewers read stock" on public.inventory_stock
  for select to authenticated using (public.has_admin_permission('inventory.view'));

drop policy if exists "Inventory viewers read movements" on public.inventory_movements;
create policy "Inventory viewers read movements" on public.inventory_movements
  for select to authenticated using (public.has_admin_permission('inventory.view'));

-- Tax & Invoices
drop policy if exists "Active admins read tax profiles/components/rates" on public.tax_profiles;
create policy "Active admins read tax profiles/components/rates" on public.tax_profiles
  for select to authenticated using (public.is_active_admin());
drop policy if exists "Tax managers manage tax profiles" on public.tax_profiles;
create policy "Tax managers manage tax profiles" on public.tax_profiles
  for all to authenticated
  using (public.has_admin_permission('tax.manage'))
  with check (public.has_admin_permission('tax.manage'));

drop policy if exists "Active admins read tax components" on public.tax_components;
create policy "Active admins read tax components" on public.tax_components
  for select to authenticated using (public.is_active_admin());
drop policy if exists "Tax managers manage tax components" on public.tax_components;
create policy "Tax managers manage tax components" on public.tax_components
  for all to authenticated
  using (public.has_admin_permission('tax.manage'))
  with check (public.has_admin_permission('tax.manage'));

drop policy if exists "Active admins read tax rates" on public.tax_rates;
create policy "Active admins read tax rates" on public.tax_rates
  for select to authenticated using (public.is_active_admin());
drop policy if exists "Tax managers manage tax rates" on public.tax_rates;
create policy "Tax managers manage tax rates" on public.tax_rates
  for all to authenticated
  using (public.has_admin_permission('tax.manage'))
  with check (public.has_admin_permission('tax.manage'));

drop policy if exists "Active admins read invoice settings" on public.invoice_settings;
create policy "Active admins read invoice settings" on public.invoice_settings
  for select to authenticated using (public.is_active_admin());
drop policy if exists "Tax managers update invoice settings" on public.invoice_settings;
create policy "Tax managers update invoice settings" on public.invoice_settings
  for all to authenticated
  using (public.has_admin_permission('tax.manage'))
  with check (public.has_admin_permission('tax.manage'));

-- Promotions / Coupons
drop policy if exists "Promotions viewers read coupons" on public.coupons;
create policy "Promotions viewers read coupons" on public.coupons
  for select to authenticated using (public.has_admin_permission('promotions.manage') or public.has_admin_permission('orders.view'));
drop policy if exists "Promotions managers manage coupons" on public.coupons;
create policy "Promotions managers manage coupons" on public.coupons
  for all to authenticated
  using (public.has_admin_permission('promotions.manage'))
  with check (public.has_admin_permission('promotions.manage'));

drop policy if exists "Promotions managers manage coupon rules" on public.coupon_rules;
create policy "Promotions managers manage coupon rules" on public.coupon_rules
  for all to authenticated
  using (public.has_admin_permission('promotions.manage'))
  with check (public.has_admin_permission('promotions.manage'));

drop policy if exists "Promotions/orders viewers read redemptions" on public.coupon_redemptions;
create policy "Promotions/orders viewers read redemptions" on public.coupon_redemptions
  for select to authenticated
  using (public.has_admin_permission('promotions.manage') or public.has_admin_permission('orders.view'));

-- Customers (PII restricted strictly to customers.view / customers.manage)
drop policy if exists "Customer viewers read customer profiles" on public.customer_profiles;
create policy "Customer viewers read customer profiles" on public.customer_profiles
  for select to authenticated using (public.has_admin_permission('customers.view'));
drop policy if exists "Customer managers update customer profiles" on public.customer_profiles;
create policy "Customer managers update customer profiles" on public.customer_profiles
  for update to authenticated
  using (public.has_admin_permission('customers.manage'))
  with check (public.has_admin_permission('customers.manage'));

drop policy if exists "Customer viewers read customer addresses" on public.customer_addresses;
create policy "Customer viewers read customer addresses" on public.customer_addresses
  for select to authenticated using (public.has_admin_permission('customers.view'));

-- Orders, Snapshots, Returns & Shipping
drop policy if exists "Order viewers read orders" on public.orders;
create policy "Order viewers read orders" on public.orders
  for select to authenticated using (public.has_admin_permission('orders.view'));
drop policy if exists "Order managers update orders" on public.orders;
create policy "Order managers update orders" on public.orders
  for update to authenticated
  using (public.has_admin_permission('orders.manage'))
  with check (public.has_admin_permission('orders.manage'));

drop policy if exists "Order viewers read order snapshots/items/tax/events" on public.order_address_snapshots;
create policy "Order viewers read order snapshots/items/tax/events" on public.order_address_snapshots
  for select to authenticated using (public.has_admin_permission('orders.view'));
drop policy if exists "Order viewers read order items" on public.order_items;
create policy "Order viewers read order items" on public.order_items
  for select to authenticated using (public.has_admin_permission('orders.view'));
drop policy if exists "Order viewers read order tax lines" on public.order_tax_lines;
create policy "Order viewers read order tax lines" on public.order_tax_lines
  for select to authenticated using (public.has_admin_permission('orders.view'));
drop policy if exists "Order viewers read order events" on public.order_events;
create policy "Order viewers read order events" on public.order_events
  for select to authenticated using (public.has_admin_permission('orders.view'));

drop policy if exists "Returns viewers read return requests" on public.return_requests;
create policy "Returns viewers read return requests" on public.return_requests
  for select to authenticated using (public.has_admin_permission('returns.manage') or public.has_admin_permission('orders.view'));
drop policy if exists "Returns managers manage return requests" on public.return_requests;
create policy "Returns managers manage return requests" on public.return_requests
  for all to authenticated
  using (public.has_admin_permission('returns.manage'))
  with check (public.has_admin_permission('returns.manage'));

drop policy if exists "Returns viewers read return items" on public.return_request_items;
create policy "Returns viewers read return items" on public.return_request_items
  for select to authenticated using (public.has_admin_permission('returns.manage') or public.has_admin_permission('orders.view'));

drop policy if exists "Shipping viewers read zones/rules/shipments" on public.shipping_zones;
create policy "Shipping viewers read zones/rules/shipments" on public.shipping_zones
  for select to authenticated using (public.is_active_admin());
drop policy if exists "Shipping managers manage zones" on public.shipping_zones;
create policy "Shipping managers manage zones" on public.shipping_zones
  for all to authenticated
  using (public.has_admin_permission('shipping.manage'))
  with check (public.has_admin_permission('shipping.manage'));

drop policy if exists "Shipping viewers read rules" on public.shipping_rules;
create policy "Shipping viewers read rules" on public.shipping_rules
  for select to authenticated using (public.is_active_admin());
drop policy if exists "Shipping managers manage rules" on public.shipping_rules;
create policy "Shipping managers manage rules" on public.shipping_rules
  for all to authenticated
  using (public.has_admin_permission('shipping.manage'))
  with check (public.has_admin_permission('shipping.manage'));

drop policy if exists "Order/shipping viewers read shipments" on public.shipments;
create policy "Order/shipping viewers read shipments" on public.shipments
  for select to authenticated using (public.has_admin_permission('orders.view') or public.has_admin_permission('shipping.manage'));
drop policy if exists "Order/shipping managers manage shipments" on public.shipments;
create policy "Order/shipping managers manage shipments" on public.shipments
  for all to authenticated
  using (public.has_admin_permission('orders.manage') or public.has_admin_permission('shipping.manage'))
  with check (public.has_admin_permission('orders.manage') or public.has_admin_permission('shipping.manage'));

drop policy if exists "Order/shipping viewers read shipment events" on public.shipment_events;
create policy "Order/shipping viewers read shipment events" on public.shipment_events
  for select to authenticated using (public.has_admin_permission('orders.view') or public.has_admin_permission('shipping.manage'));
drop policy if exists "Order/shipping managers insert shipment events" on public.shipment_events;
create policy "Order/shipping managers insert shipment events" on public.shipment_events
  for insert to authenticated
  with check (public.has_admin_permission('orders.manage') or public.has_admin_permission('shipping.manage'));

-- Content, Reviews & Support
drop policy if exists "Active admins read banners" on public.homepage_banners;
create policy "Active admins read banners" on public.homepage_banners
  for select to authenticated using (public.is_active_admin());
drop policy if exists "Content managers manage banners" on public.homepage_banners;
create policy "Content managers manage banners" on public.homepage_banners
  for all to authenticated
  using (public.has_admin_permission('content.manage'))
  with check (public.has_admin_permission('content.manage'));

drop policy if exists "Active admins read content posts" on public.content_posts;
create policy "Active admins read content posts" on public.content_posts
  for select to authenticated using (public.is_active_admin());
drop policy if exists "Content managers manage posts" on public.content_posts;
create policy "Content managers manage posts" on public.content_posts
  for all to authenticated
  using (public.has_admin_permission('content.manage'))
  with check (public.has_admin_permission('content.manage'));

drop policy if exists "Review moderators read reviews" on public.product_reviews;
create policy "Review moderators read reviews" on public.product_reviews
  for select to authenticated using (public.has_admin_permission('reviews.moderate') or public.has_admin_permission('catalogue.manage'));
drop policy if exists "Review moderators update reviews" on public.product_reviews;
create policy "Review moderators update reviews" on public.product_reviews
  for update to authenticated
  using (public.has_admin_permission('reviews.moderate'))
  with check (public.has_admin_permission('reviews.moderate'));

drop policy if exists "Support agents read support enquiries" on public.support_enquiries;
create policy "Support agents read support enquiries" on public.support_enquiries
  for select to authenticated using (public.has_admin_permission('support.manage'));
drop policy if exists "Support agents update support enquiries" on public.support_enquiries;
create policy "Support agents update support enquiries" on public.support_enquiries
  for update to authenticated
  using (public.has_admin_permission('support.manage'))
  with check (public.has_admin_permission('support.manage'));

-- Notifications & Immutable Audit Logs
drop policy if exists "Active admins read notifications" on public.admin_notifications;
create policy "Active admins read notifications" on public.admin_notifications
  for select to authenticated using (public.is_active_admin());

drop policy if exists "Admins manage own notification read state" on public.admin_notification_reads;
create policy "Admins manage own notification read state" on public.admin_notification_reads
  for all to authenticated
  using (user_id = auth.uid() and public.is_active_admin())
  with check (user_id = auth.uid() and public.is_active_admin());

drop policy if exists "Audit viewers read audit logs" on public.audit_logs;
create policy "Audit viewers read audit logs" on public.audit_logs
  for select to authenticated using (public.has_admin_permission('audit.view'));
drop policy if exists "Active admins append audit logs" on public.audit_logs;
create policy "Active admins append audit logs" on public.audit_logs
  for insert to authenticated
  with check (public.is_active_admin() and actor_user_id = auth.uid());

-- ============================================================================
-- SECTION 21: STORAGE BUCKETS & OBJECT POLICIES
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('product-media', 'product-media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('brand-assets', 'brand-assets', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']),
  ('content-media', 'content-media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('admin-private', 'admin-private', false, 10485760, array['application/pdf', 'text/csv', 'image/png', 'image/jpeg'])
on conflict (id) do nothing;

-- Public-read product/brand/content media; admin-only writes with safe prefix checks
drop policy if exists "Public read product/brand/content media" on storage.objects;
create policy "Public read product/brand/content media" on storage.objects
  for select
  using (bucket_id in ('product-media', 'brand-assets', 'content-media'));

drop policy if exists "Catalogue admins upload/update/delete product-media" on storage.objects;
create policy "Catalogue admins upload/update/delete product-media" on storage.objects
  for all to authenticated
  using (bucket_id = 'product-media' and public.has_admin_permission('catalogue.manage'))
  with check (
    bucket_id = 'product-media'
    and public.has_admin_permission('catalogue.manage')
    and name not like '%..%'
  );

drop policy if exists "Content/settings admins manage brand and content media" on storage.objects;
create policy "Content/settings admins manage brand and content media" on storage.objects
  for all to authenticated
  using (
    bucket_id in ('brand-assets', 'content-media')
    and (public.has_admin_permission('content.manage') or public.has_admin_permission('settings.manage'))
  )
  with check (
    bucket_id in ('brand-assets', 'content-media')
    and (public.has_admin_permission('content.manage') or public.has_admin_permission('settings.manage'))
    and name not like '%..%'
  );

drop policy if exists "Active admins read/write private admin bucket" on storage.objects;
create policy "Active admins read/write private admin bucket" on storage.objects
  for all to authenticated
  using (bucket_id = 'admin-private' and public.is_active_admin())
  with check (
    bucket_id = 'admin-private'
    and public.is_active_admin()
    and name not like '%..%'
  );

-- ============================================================================
-- SECTION 22: MINIMAL CONFIGURATION SEEDS (NO FAKE TRANSACTIONS OR TAX RATES)
-- ============================================================================
insert into public.store_settings (id, store_name, default_currency, locale, timezone)
values (1, 'ANEXIA', 'INR', 'en-IN', 'Asia/Kolkata')
on conflict (id) do nothing;

insert into public.invoice_settings (id)
values (1)
on conflict (id) do nothing;

insert into public.brands (slug, name, description, is_store_brand, is_active)
values ('anexia', 'ANEXIA', 'Single-brand skincare and beauty house.', true, true)
on conflict (slug) do nothing;

insert into public.inventory_locations (code, name, is_default, is_active)
values ('MAIN-IN', 'Main Warehouse', true, true)
on conflict (code) do nothing;

-- Approved initial categories & subcategories
insert into public.categories (slug, name, description, sort_order, is_active)
values
  ('face-care', 'Face Care', 'Serums, moisturizers, cleansers, and face creams.', 1, true),
  ('body-care', 'Body Care', 'Body lotions, body oils, and body washes.', 2, true),
  ('lip-care', 'Lip Care', 'Lipsticks and nourishing lip balms.', 3, true),
  ('gift-sets', 'Gift Sets', 'Curated skincare bundles and gift boxes.', 4, true)
on conflict (slug) do nothing;

insert into public.categories (parent_id, slug, name, sort_order, is_active)
select p.id, v.slug, v.name, v.sort_order, true
from (values
  ('face-care', 'serums', 'Serums', 1),
  ('face-care', 'moisturizers', 'Moisturizers', 2),
  ('face-care', 'cleansers', 'Cleansers', 3),
  ('face-care', 'face-creams', 'Face Creams', 4),
  ('body-care', 'body-lotions', 'Body Lotions', 1),
  ('body-care', 'body-oils', 'Body Oils', 2),
  ('body-care', 'body-washes', 'Body Washes', 3),
  ('lip-care', 'lipsticks', 'Lipsticks', 1),
  ('lip-care', 'lip-balms', 'Lip Balms', 2),
  ('gift-sets', 'skincare-bundles', 'Skincare Bundles', 1),
  ('gift-sets', 'gift-boxes', 'Gift Boxes', 2)
) as v(parent_slug, slug, name, sort_order)
join public.categories p on p.slug = v.parent_slug
on conflict (slug) do nothing;

-- Tax component labels only (rates intentionally NOT seeded)
insert into public.tax_components (code, name, description, is_active)
values
  ('CGST', 'Central GST', 'Configurable intrastate central tax component (rate pending verification)', true),
  ('SGST', 'State GST', 'Configurable intrastate state tax component (rate pending verification)', true),
  ('IGST', 'Integrated GST', 'Configurable interstate tax component (rate pending verification)', true)
on conflict (code) do nothing;

-- Granular permissions & starter role templates
insert into public.admin_permissions (key, module, description) values
  ('dashboard.view', 'overview', 'View real-time dashboard metrics'),
  ('catalogue.manage', 'catalogue', 'Manage products, variants, categories, brands, and media'),
  ('inventory.view', 'inventory', 'View stock balances, movements, and suppliers'),
  ('inventory.adjust', 'inventory', 'Record stock adjustments and manage suppliers'),
  ('orders.view', 'orders', 'View orders, line items, and order snapshots'),
  ('orders.manage', 'orders', 'Transition order status and update fulfilment tracking'),
  ('customers.view', 'customers', 'View restricted customer profiles and order history'),
  ('customers.manage', 'customers', 'Update/archive eligible customer profiles'),
  ('promotions.manage', 'promotions', 'Manage coupons and promotional rules'),
  ('returns.manage', 'returns', 'Manage internal return and refund workflow records'),
  ('reviews.moderate', 'reviews', 'Approve or reject product reviews'),
  ('content.manage', 'content', 'Manage homepage banners and journal/blog posts'),
  ('shipping.manage', 'shipping', 'Configure shipping zones, rules, and manual shipments'),
  ('tax.manage', 'tax', 'Configure GST/tax profiles, rates, and invoice settings'),
  ('support.manage', 'support', 'Manage customer support enquiries'),
  ('staff.manage', 'staff', 'Manage admin profiles, roles, and permission assignments'),
  ('audit.view', 'audit', 'View immutable activity audit logs'),
  ('settings.manage', 'settings', 'Manage store identity and warehouse location settings')
on conflict (key) do nothing;

insert into public.admin_roles (key, name, description, is_system) values
  ('owner_admin', 'Owner Administrator', 'Full store, tax, security, and staff access', true),
  ('catalogue_manager', 'Catalogue Manager', 'Manage products, variants, categories, brands, and media', true),
  ('inventory_manager', 'Inventory Manager', 'Manage stock balances, movements, and suppliers', true),
  ('order_operator', 'Order & Fulfilment Operator', 'Process orders, returns, and manual shipments', true),
  ('content_manager', 'Content Manager', 'Manage banners, blog posts, and review moderation', true),
  ('support_agent', 'Customer Support Agent', 'View orders/customers and handle support enquiries', true)
on conflict (key) do nothing;

-- Map permissions to starter roles (least privilege)
insert into public.admin_role_permissions (role_id, permission_key)
select r.id, p.key
from public.admin_roles r
join public.admin_permissions p on (
  r.key = 'owner_admin'
  or (r.key = 'catalogue_manager' and p.key in ('dashboard.view', 'catalogue.manage'))
  or (r.key = 'inventory_manager' and p.key in ('dashboard.view', 'inventory.view', 'inventory.adjust'))
  or (r.key = 'order_operator' and p.key in ('dashboard.view', 'orders.view', 'orders.manage', 'returns.manage', 'shipping.manage', 'customers.view'))
  or (r.key = 'content_manager' and p.key in ('dashboard.view', 'content.manage', 'reviews.moderate'))
  or (r.key = 'support_agent' and p.key in ('dashboard.view', 'orders.view', 'customers.view', 'support.manage', 'returns.manage'))
)
on conflict do nothing;

-- ============================================================================
-- SECTION 23: READ-ONLY VERIFICATION QUERIES
-- ============================================================================
select tablename, rowsecurity as rls_enabled
from pg_tables
where schemaname = 'public'
order by tablename;

select id as bucket_id, public as is_public, file_size_limit
from storage.buckets
where id in ('product-media', 'brand-assets', 'content-media', 'admin-private')
order by id;

select r.key as role_key, count(rp.permission_key) as permission_count
from public.admin_roles r
left join public.admin_role_permissions rp on rp.role_id = r.id
group by r.key
order by r.key;

select slug, name, parent_id is not null as is_subcategory
from public.categories
order by sort_order, slug;
