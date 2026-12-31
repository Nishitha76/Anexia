-- ============================================================================
-- ANEXIA — Phase 2 Storefront Additive Migration
-- ============================================================================
-- Purpose: Add storefront customer identity ownership, cart/wishlist persistence,
--          public catalogue read policies, customer-safe stock/coupon/review RPCs,
--          and atomic payment-not-integrated order placement (no admin RLS relaxed).
-- Rerun safety: Uses IF NOT EXISTS, ADD COLUMN IF NOT EXISTS, CREATE OR REPLACE,
--               and DROP POLICY IF EXISTS. Never drops tables or deletes data.
-- ============================================================================

-- ============================================================================
-- SECTION 1: ADDITIVE TABLES (CARTS, CART ITEMS, WISHLISTS) & COLUMNS
-- ============================================================================
create table if not exists public.carts (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null unique references public.customer_profiles(id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  quantity integer not null check (quantity > 0 and quantity <= 20),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (cart_id, variant_id)
);

create table if not exists public.wishlists (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customer_profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  unique (customer_id, product_id)
);

alter table public.coupons
  add column if not exists is_public boolean not null default false;

alter table public.orders
  add column if not exists idempotency_key text;

create unique index if not exists uq_orders_customer_idempotency
  on public.orders (customer_id, idempotency_key)
  where idempotency_key is not null;

create unique index if not exists uq_reviews_customer_product
  on public.product_reviews (product_id, customer_id)
  where customer_id is not null;

create index if not exists idx_cart_items_cart on public.cart_items (cart_id);
create index if not exists idx_wishlists_customer on public.wishlists (customer_id);

drop trigger if exists trg_carts_updated_at on public.carts;
create trigger trg_carts_updated_at
  before update on public.carts
  for each row execute function public.set_updated_at();

drop trigger if exists trg_cart_items_updated_at on public.cart_items;
create trigger trg_cart_items_updated_at
  before update on public.cart_items
  for each row execute function public.set_updated_at();

alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.wishlists enable row level security;

-- ============================================================================
-- SECTION 2: CUSTOMER IDENTITY HELPERS & EFFECTIVE PRICING
-- ============================================================================
create or replace function public.current_customer_profile_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select cp.id
    from public.customer_profiles cp
   where cp.auth_user_id = auth.uid()
     and cp.is_archived = false
   limit 1;
$$;

revoke all on function public.current_customer_profile_id() from public;
grant execute on function public.current_customer_profile_id() to authenticated;

create or replace function public.ensure_customer_profile(
  p_full_name text default null,
  p_phone text default null
)
returns public.customer_profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_email_confirmed timestamptz;
  v_meta_name text;
  v_profile public.customer_profiles;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select lower(trim(email)), email_confirmed_at, coalesce(raw_user_meta_data ->> 'full_name', '')
    into v_email, v_email_confirmed, v_meta_name
    from auth.users
   where id = v_uid;

  if v_email is null or v_email = '' then
    raise exception 'Authenticated user email unavailable';
  end if;

  select * into v_profile
    from public.customer_profiles
   where auth_user_id = v_uid
   limit 1;

  if found then
    if (p_full_name is not null and trim(p_full_name) <> '') or (p_phone is not null and trim(p_phone) <> '') then
      update public.customer_profiles
         set full_name = coalesce(nullif(trim(p_full_name), ''), full_name),
             phone = coalesce(nullif(trim(p_phone), ''), phone),
             is_guest_only = false
       where id = v_profile.id
       returning * into v_profile;
    end if;
    return v_profile;
  end if;

  -- Link legacy unowned guest profile ONLY if auth email is confirmed
  if v_email_confirmed is not null then
    update public.customer_profiles
       set auth_user_id = v_uid,
           full_name = coalesce(nullif(trim(p_full_name), ''), nullif(full_name, ''), nullif(trim(v_meta_name), ''), split_part(v_email, '@', 1)),
           phone = coalesce(nullif(trim(p_phone), ''), phone),
           is_guest_only = false
     where lower(email) = v_email
       and auth_user_id is null
       and is_archived = false
     returning * into v_profile;

    if found then
      return v_profile;
    end if;
  end if;

  insert into public.customer_profiles (auth_user_id, email, full_name, phone, is_guest_only, is_archived)
  values (
    v_uid,
    v_email,
    coalesce(nullif(trim(p_full_name), ''), nullif(trim(v_meta_name), ''), split_part(v_email, '@', 1)),
    coalesce(trim(p_phone), ''),
    false,
    false
  )
  on conflict (email) do update
    set auth_user_id = coalesce(public.customer_profiles.auth_user_id, v_uid),
        full_name = coalesce(nullif(trim(p_full_name), ''), public.customer_profiles.full_name),
        phone = coalesce(nullif(trim(p_phone), ''), public.customer_profiles.phone),
        is_guest_only = false
  where public.customer_profiles.auth_user_id = v_uid or public.customer_profiles.auth_user_id is null
  returning * into v_profile;

  return v_profile;
end;
$$;

revoke all on function public.ensure_customer_profile(text, text) from public;
grant execute on function public.ensure_customer_profile(text, text) to authenticated;

create or replace function public.effective_variant_price(v public.product_variants)
returns numeric(12,2)
language sql
stable
as $$
  select case
    when v.sale_price is not null
      and (v.sale_starts_at is null or v.sale_starts_at <= timezone('utc', now()))
      and (v.sale_ends_at is null or v.sale_ends_at >= timezone('utc', now()))
    then v.sale_price
    else v.base_price
  end;
$$;

-- ============================================================================
-- SECTION 3: PUBLIC READ & CUSTOMER-OWNED RLS POLICIES (ADDITIVE ONLY)
-- ============================================================================
drop policy if exists "Public read active brands" on public.brands;
create policy "Public read active brands" on public.brands
  for select to anon, authenticated
  using (is_active = true);

drop policy if exists "Public read active categories" on public.categories;
create policy "Public read active categories" on public.categories
  for select to anon, authenticated
  using (is_active = true);

drop policy if exists "Public read active products" on public.products;
create policy "Public read active products" on public.products
  for select to anon, authenticated
  using (status = 'active');

drop policy if exists "Public read active product variants" on public.product_variants;
create policy "Public read active product variants" on public.product_variants
  for select to anon, authenticated
  using (
    is_active = true
    and exists (
      select 1 from public.products p
       where p.id = product_id and p.status = 'active'
    )
  );

drop policy if exists "Public read product attributes" on public.product_attributes;
create policy "Public read product attributes" on public.product_attributes
  for select to anon, authenticated using (true);

drop policy if exists "Public read product attribute values" on public.product_attribute_values;
create policy "Public read product attribute values" on public.product_attribute_values
  for select to anon, authenticated using (true);

drop policy if exists "Public read active variant attribute values" on public.product_variant_attribute_values;
create policy "Public read active variant attribute values" on public.product_variant_attribute_values
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.product_variants pv
      join public.products p on p.id = pv.product_id
      where pv.id = variant_id and pv.is_active = true and p.status = 'active'
    )
  );

drop policy if exists "Public read active product images" on public.product_images;
create policy "Public read active product images" on public.product_images
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.products p
       where p.id = product_id and p.status = 'active'
    )
  );

drop policy if exists "Public read active homepage banners" on public.homepage_banners;
create policy "Public read active homepage banners" on public.homepage_banners
  for select to anon, authenticated
  using (
    is_active = true
    and (starts_at is null or starts_at <= timezone('utc', now()))
    and (ends_at is null or ends_at >= timezone('utc', now()))
  );

drop policy if exists "Public read published content posts" on public.content_posts;
create policy "Public read published content posts" on public.content_posts
  for select to anon, authenticated
  using (status = 'published');

drop policy if exists "Public read approved product reviews" on public.product_reviews;
create policy "Public read approved product reviews" on public.product_reviews
  for select to anon, authenticated
  using (moderation_status = 'approved');

drop policy if exists "Customers read own product reviews" on public.product_reviews;
create policy "Customers read own product reviews" on public.product_reviews
  for select to authenticated
  using (customer_id = public.current_customer_profile_id());

drop policy if exists "Public read active shipping zones" on public.shipping_zones;
create policy "Public read active shipping zones" on public.shipping_zones
  for select to anon, authenticated
  using (is_active = true);

drop policy if exists "Public read active shipping rules" on public.shipping_rules;
create policy "Public read active shipping rules" on public.shipping_rules
  for select to anon, authenticated
  using (is_active = true);

drop policy if exists "Public read active tax profiles" on public.tax_profiles;
create policy "Public read active tax profiles" on public.tax_profiles
  for select to anon, authenticated
  using (is_active = true);

drop policy if exists "Public read active tax components" on public.tax_components;
create policy "Public read active tax components" on public.tax_components
  for select to anon, authenticated
  using (is_active = true);

drop policy if exists "Public read active tax rates" on public.tax_rates;
create policy "Public read active tax rates" on public.tax_rates
  for select to anon, authenticated
  using (
    is_active = true
    and effective_from <= current_date
    and (effective_to is null or effective_to >= current_date)
  );

drop policy if exists "Public read public active coupons" on public.coupons;
create policy "Public read public active coupons" on public.coupons
  for select to anon, authenticated
  using (
    is_active = true
    and is_public = true
    and (starts_at is null or starts_at <= timezone('utc', now()))
    and (ends_at is null or ends_at >= timezone('utc', now()))
  );

drop policy if exists "Public submit open support enquiries" on public.support_enquiries;
create policy "Public submit open support enquiries" on public.support_enquiries
  for insert to anon, authenticated
  with check (
    status = 'open'
    and internal_note = ''
    and assigned_to is null
    and order_id is null
    and (customer_id is null or customer_id = public.current_customer_profile_id())
  );

-- Customer profile & address ownership
drop policy if exists "Customers read own profile" on public.customer_profiles;
create policy "Customers read own profile" on public.customer_profiles
  for select to authenticated
  using (auth_user_id = auth.uid() and is_archived = false);

drop policy if exists "Customers update own profile" on public.customer_profiles;
create policy "Customers update own profile" on public.customer_profiles
  for update to authenticated
  using (auth_user_id = auth.uid() and is_archived = false)
  with check (auth_user_id = auth.uid() and is_guest_only = false and is_archived = false);

drop policy if exists "Customers manage own addresses" on public.customer_addresses;
create policy "Customers manage own addresses" on public.customer_addresses
  for all to authenticated
  using (customer_id = public.current_customer_profile_id())
  with check (customer_id = public.current_customer_profile_id());

-- Customer carts & wishlists ownership
drop policy if exists "Customers manage own cart" on public.carts;
create policy "Customers manage own cart" on public.carts
  for all to authenticated
  using (customer_id = public.current_customer_profile_id())
  with check (customer_id = public.current_customer_profile_id());

drop policy if exists "Customers manage own cart items" on public.cart_items;
create policy "Customers manage own cart items" on public.cart_items
  for all to authenticated
  using (
    exists (
      select 1 from public.carts c
       where c.id = cart_id and c.customer_id = public.current_customer_profile_id()
    )
  )
  with check (
    exists (
      select 1 from public.carts c
       where c.id = cart_id and c.customer_id = public.current_customer_profile_id()
    )
  );

drop policy if exists "Customers manage own wishlist" on public.wishlists;
create policy "Customers manage own wishlist" on public.wishlists
  for all to authenticated
  using (customer_id = public.current_customer_profile_id())
  with check (customer_id = public.current_customer_profile_id());

-- ============================================================================
-- SECTION 4: SAFE STOREFRONT RPCs (SETTINGS, STOCK, COUPONS, REVIEWS, CHECKOUT)
-- ============================================================================
create or replace function public.get_storefront_settings()
returns table (
  store_name text,
  default_currency char(3),
  locale text,
  timezone text,
  seo_default_title text,
  seo_default_description text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    s.store_name,
    s.default_currency,
    s.locale,
    s.timezone,
    s.seo_default_title,
    s.seo_default_description
  from public.store_settings s
  where s.id = 1;
$$;

revoke all on function public.get_storefront_settings() from public;
grant execute on function public.get_storefront_settings() to anon, authenticated;

-- Capped stock availability helper (never exposes exact warehouse counts)
create or replace function public.get_storefront_variant_availability(p_variant_ids uuid[] default null)
returns table (
  variant_id uuid,
  in_stock boolean,
  stock_status text,
  max_orderable integer
)
language sql
stable
security definer
set search_path = public
as $$
  select
    pv.id as variant_id,
    coalesce(sum(case when loc.id is not null then greatest(0, st.quantity_on_hand - st.quantity_reserved) else 0 end), 0) > 0 as in_stock,
    case
      when coalesce(sum(case when loc.id is not null then greatest(0, st.quantity_on_hand - st.quantity_reserved) else 0 end), 0) <= 0 then 'out_of_stock'
      when coalesce(sum(case when loc.id is not null then greatest(0, st.quantity_on_hand - st.quantity_reserved) else 0 end), 0) <= 3 then 'low_stock'
      else 'in_stock'
    end as stock_status,
    least(10, coalesce(sum(case when loc.id is not null then greatest(0, st.quantity_on_hand - st.quantity_reserved) else 0 end), 0)::integer) as max_orderable
  from public.product_variants pv
  join public.products p on p.id = pv.product_id
  left join public.inventory_stock st on st.variant_id = pv.id
  left join public.inventory_locations loc on loc.id = st.location_id and loc.is_active = true
  where pv.is_active = true
    and p.status = 'active'
    and (p_variant_ids is null or pv.id = any(p_variant_ids))
  group by pv.id;
$$;

revoke all on function public.get_storefront_variant_availability(uuid[]) from public;
grant execute on function public.get_storefront_variant_availability(uuid[]) to anon, authenticated;

-- Customer-safe coupon validator using authoritative variant prices
create or replace function public.validate_storefront_coupon(
  p_code text,
  p_items jsonb default '[]'::jsonb
)
returns table (
  valid boolean,
  coupon_id uuid,
  code text,
  title text,
  discount_amount numeric(12,2),
  reason text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_coupon public.coupons;
  v_customer_id uuid := public.current_customer_profile_id();
  v_eligible_subtotal numeric(12,2) := 0;
  v_cart_subtotal numeric(12,2) := 0;
  v_discount numeric(12,2) := 0;
  v_has_rules boolean := false;
  v_customer_uses integer := 0;
  v_prior_orders integer := 0;
begin
  select * into v_coupon
    from public.coupons
   where upper(public.coupons.code) = upper(trim(coalesce(p_code, '')))
     and is_active = true;

  if not found then
    return query select false, null::uuid, upper(trim(coalesce(p_code, ''))), ''::text, 0::numeric(12,2), 'Invalid or inactive coupon code';
    return;
  end if;

  if v_coupon.starts_at is not null and timezone('utc', now()) < v_coupon.starts_at then
    return query select false, v_coupon.id, v_coupon.code, v_coupon.title, 0::numeric(12,2), 'Coupon is not active yet';
    return;
  end if;

  if v_coupon.ends_at is not null and timezone('utc', now()) > v_coupon.ends_at then
    return query select false, v_coupon.id, v_coupon.code, v_coupon.title, 0::numeric(12,2), 'Coupon has expired';
    return;
  end if;

  if v_coupon.usage_limit is not null and v_coupon.used_count >= v_coupon.usage_limit then
    return query select false, v_coupon.id, v_coupon.code, v_coupon.title, 0::numeric(12,2), 'Coupon usage limit reached';
    return;
  end if;

  if v_customer_id is not null and v_coupon.per_customer_limit is not null then
    select count(*) into v_customer_uses
      from public.coupon_redemptions
     where coupon_id = v_coupon.id and customer_id = v_customer_id;
    if v_customer_uses >= v_coupon.per_customer_limit then
      return query select false, v_coupon.id, v_coupon.code, v_coupon.title, 0::numeric(12,2), 'Per-customer usage limit reached';
      return;
    end if;
  end if;

  if v_coupon.first_order_only then
    if v_customer_id is null then
      return query select false, v_coupon.id, v_coupon.code, v_coupon.title, 0::numeric(12,2), 'Sign in required to verify first-order eligibility';
      return;
    end if;
    select count(*) into v_prior_orders
      from public.orders
     where customer_id = v_customer_id and order_status <> 'cancelled';
    if v_prior_orders > 0 then
      return query select false, v_coupon.id, v_coupon.code, v_coupon.title, 0::numeric(12,2), 'Valid on your first ANEXIA order only';
      return;
    end if;
  end if;

  select exists(select 1 from public.coupon_rules cr where cr.coupon_id = v_coupon.id)
    into v_has_rules;

  with req_items as (
    select
      (item ->> 'variantId')::uuid as variant_id,
      greatest(1, least(20, coalesce((item ->> 'quantity')::integer, 1))) as qty
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) item
    where (item ->> 'variantId') ~* '^[0-9a-f-]{36}$'
  ),
  priced as (
    select
      r.qty,
      public.effective_variant_price(pv) as unit_price,
      p.id as product_id,
      p.category_id,
      c.parent_id as parent_category_id
    from req_items r
    join public.product_variants pv on pv.id = r.variant_id and pv.is_active = true
    join public.products p on p.id = pv.product_id and p.status = 'active'
    join public.categories c on c.id = p.category_id
  )
  select
    coalesce(sum(unit_price * qty), 0),
    coalesce(sum(
      case
        when not v_has_rules then unit_price * qty
        when exists (
          select 1 from public.coupon_rules cr
           where cr.coupon_id = v_coupon.id
             and (
               (cr.target_type = 'product' and cr.target_id = priced.product_id)
               or (cr.target_type = 'category' and (cr.target_id = priced.category_id or cr.target_id = priced.parent_category_id))
             )
        ) then unit_price * qty
        else 0
      end
    ), 0)
  into v_cart_subtotal, v_eligible_subtotal
  from priced;

  if v_cart_subtotal <= 0 then
    return query select false, v_coupon.id, v_coupon.code, v_coupon.title, 0::numeric(12,2), 'Your bag has no eligible active items';
    return;
  end if;

  if v_has_rules and v_eligible_subtotal <= 0 then
    return query select false, v_coupon.id, v_coupon.code, v_coupon.title, 0::numeric(12,2), 'Coupon does not apply to items in your bag';
    return;
  end if;

  if v_cart_subtotal < v_coupon.min_order_amount then
    return query select false, v_coupon.id, v_coupon.code, v_coupon.title, 0::numeric(12,2), format('Minimum order amount of INR %s required', v_coupon.min_order_amount);
    return;
  end if;

  if v_coupon.discount_type = 'percentage' then
    v_discount := round((v_eligible_subtotal * v_coupon.discount_value) / 100.0, 2);
    if v_coupon.max_discount_amount is not null then
      v_discount := least(v_discount, v_coupon.max_discount_amount);
    end if;
  else
    v_discount := v_coupon.discount_value;
  end if;

  v_discount := least(v_discount, v_eligible_subtotal);
  return query select true, v_coupon.id, v_coupon.code, v_coupon.title, v_discount, 'Coupon applied';
end;
$$;

revoke all on function public.validate_storefront_coupon(text, jsonb) from public;
grant execute on function public.validate_storefront_coupon(text, jsonb) to anon, authenticated;

-- Customer review submission & pending edit/delete RPCs (server derives is_verified_purchase)
create or replace function public.submit_storefront_review(
  p_product_id uuid,
  p_rating integer,
  p_title text,
  p_body text
)
returns public.product_reviews
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer public.customer_profiles;
  v_verified boolean := false;
  v_review public.product_reviews;
begin
  if auth.uid() is null then
    raise exception 'Please sign in to submit a review';
  end if;
  if p_rating < 1 or p_rating > 5 then
    raise exception 'Rating must be between 1 and 5';
  end if;
  if length(trim(coalesce(p_body, ''))) < 10 then
    raise exception 'Review text must be at least 10 characters';
  end if;

  v_customer := public.ensure_customer_profile(null, null);

  select exists (
    select 1
      from public.orders o
      join public.order_items oi on oi.order_id = o.id
     where o.customer_id = v_customer.id
       and oi.product_id = p_product_id
       and o.order_status = 'delivered'
  ) into v_verified;

  insert into public.product_reviews (
    product_id, customer_id, author_name, rating, title, body,
    is_verified_purchase, moderation_status
  )
  values (
    p_product_id,
    v_customer.id,
    coalesce(nullif(trim(v_customer.full_name), ''), 'ANEXIA Customer'),
    p_rating,
    trim(coalesce(p_title, '')),
    trim(p_body),
    v_verified,
    'pending'
  )
  on conflict (product_id, customer_id) where customer_id is not null do update
    set rating = excluded.rating,
        title = excluded.title,
        body = excluded.body,
        is_verified_purchase = excluded.is_verified_purchase,
        moderation_status = 'pending',
        moderated_by = null,
        moderated_at = null
   where public.product_reviews.moderation_status = 'pending'
  returning * into v_review;

  if not found then
    raise exception 'You have already submitted a moderated review for this product';
  end if;

  return v_review;
end;
$$;

revoke all on function public.submit_storefront_review(uuid, integer, text, text) from public;
grant execute on function public.submit_storefront_review(uuid, integer, text, text) to authenticated;

create or replace function public.delete_own_pending_review(p_review_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer_id uuid := public.current_customer_profile_id();
begin
  if v_customer_id is null then
    raise exception 'Unauthorized';
  end if;
  delete from public.product_reviews
   where id = p_review_id
     and customer_id = v_customer_id
     and moderation_status = 'pending';
  if not found then
    raise exception 'Pending review not found or cannot be deleted after moderation';
  end if;
end;
$$;

revoke all on function public.delete_own_pending_review(uuid) from public;
grant execute on function public.delete_own_pending_review(uuid) to authenticated;

-- Trusted server-side checkout preview & atomic idempotent order placement (payment_status = not_integrated)
create or replace function public.preview_storefront_checkout(
  p_address_id uuid default null,
  p_coupon_code text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_customer_id uuid := public.current_customer_profile_id();
  v_cart_id uuid;
  v_items_json jsonb := '[]'::jsonb;
  v_coupon_items jsonb := '[]'::jsonb;
  v_subtotal numeric(12,2) := 0;
  v_discount numeric(12,2) := 0;
  v_coupon_valid boolean := false;
  v_coupon_reason text := null;
  v_applied_code text := null;
  v_shipping numeric(12,2) := 0;
  v_shipping_note text := 'Calculated per configured shipping rules';
  v_tax numeric(12,2) := 0;
  v_tax_configured boolean := false;
  v_tax_lines jsonb := '[]'::jsonb;
  v_dest_state text := '';
  v_reg_state text := '';
  v_intrastate boolean := true;
  v_rule record;
  v_has_unavailable boolean := false;
begin
  if v_customer_id is null then
    raise exception 'Authentication required';
  end if;

  if p_address_id is not null then
    select state into v_dest_state
      from public.customer_addresses
     where id = p_address_id and customer_id = v_customer_id;
  end if;

  select registered_state into v_reg_state from public.invoice_settings where id = 1;
  if trim(coalesce(v_dest_state, '')) <> '' and trim(coalesce(v_reg_state, '')) <> '' then
    v_intrastate := lower(trim(v_dest_state)) = lower(trim(v_reg_state));
  end if;

  select id into v_cart_id from public.carts where customer_id = v_customer_id;
  if v_cart_id is null then
    return jsonb_build_object(
      'items', '[]'::jsonb,
      'subtotal', 0,
      'discount', 0,
      'shipping', 0,
      'shippingNote', 'Bag is empty',
      'tax', 0,
      'taxConfigured', false,
      'taxLines', '[]'::jsonb,
      'total', 0,
      'hasUnavailableItems', false
    );
  end if;

  select
    coalesce(jsonb_agg(jsonb_build_object(
      'variantId', ci.variant_id,
      'productId', p.id,
      'productName', p.name,
      'productSlug', p.slug,
      'variantLabel', pv.label,
      'sku', pv.sku,
      'quantity', ci.quantity,
      'unitPrice', public.effective_variant_price(pv),
      'mrp', pv.mrp,
      'lineTotal', round(public.effective_variant_price(pv) * ci.quantity, 2),
      'availableQty', coalesce((
        select sum(greatest(0, st.quantity_on_hand - st.quantity_reserved))
          from public.inventory_stock st
          join public.inventory_locations loc on loc.id = st.location_id and loc.is_active = true
         where st.variant_id = pv.id
      ), 0),
      'isAvailable', (
        p.status = 'active' and pv.is_active = true and coalesce((
          select sum(greatest(0, st.quantity_on_hand - st.quantity_reserved))
            from public.inventory_stock st
            join public.inventory_locations loc on loc.id = st.location_id and loc.is_active = true
           where st.variant_id = pv.id
        ), 0) >= ci.quantity
      )
    ) order by ci.created_at), '[]'::jsonb),
    coalesce(jsonb_agg(jsonb_build_object('variantId', ci.variant_id, 'quantity', ci.quantity))
      filter (where p.status = 'active' and pv.is_active = true), '[]'::jsonb),
    coalesce(sum(round(public.effective_variant_price(pv) * ci.quantity, 2))
      filter (where p.status = 'active' and pv.is_active = true), 0),
    bool_or(
      p.status <> 'active' or pv.is_active <> true or coalesce((
        select sum(greatest(0, st.quantity_on_hand - st.quantity_reserved))
          from public.inventory_stock st
          join public.inventory_locations loc on loc.id = st.location_id and loc.is_active = true
         where st.variant_id = pv.id
      ), 0) < ci.quantity
    )
  into v_items_json, v_coupon_items, v_subtotal, v_has_unavailable
  from public.cart_items ci
  join public.product_variants pv on pv.id = ci.variant_id
  join public.products p on p.id = pv.product_id
  where ci.cart_id = v_cart_id;

  if trim(coalesce(p_coupon_code, '')) <> '' then
    select valid, discount_amount, reason, code
      into v_coupon_valid, v_discount, v_coupon_reason, v_applied_code
      from public.validate_storefront_coupon(p_coupon_code, v_coupon_items);
    if not v_coupon_valid then
      v_discount := 0;
      v_applied_code := null;
    end if;
  end if;

  select sr.flat_rate, sr.free_shipping_threshold, sr.handling_note
    into v_rule
    from public.shipping_rules sr
    join public.shipping_zones sz on sz.id = sr.zone_id and sz.is_active = true
   where sr.is_active = true
   order by sr.created_at asc
   limit 1;

  if found then
    if v_rule.free_shipping_threshold is not null and greatest(0, v_subtotal - v_discount) >= v_rule.free_shipping_threshold then
      v_shipping := 0;
    else
      v_shipping := v_rule.flat_rate;
    end if;
    v_shipping_note := v_rule.handling_note;
  else
    v_shipping := 0;
    v_shipping_note := 'Shipping rule not yet configured; shipping confirmed after order review.';
  end if;

  -- Compute GST lines strictly from configured active effective-dated tax_rates (0 when unconfigured)
  with line_tax as (
    select
      tc.code as component_code,
      tc.name as component_name,
      tr.rate_percent,
      round(
        (round(public.effective_variant_price(pv) * ci.quantity, 2) *
          case when v_subtotal > 0 then greatest(0, v_subtotal - v_discount) / v_subtotal else 1 end
        ), 2
      ) as taxable_amount,
      round(
        (round(public.effective_variant_price(pv) * ci.quantity, 2) *
          case when v_subtotal > 0 then greatest(0, v_subtotal - v_discount) / v_subtotal else 1 end
        ) * tr.rate_percent / 100.0, 2
      ) as line_tax_amount
    from public.cart_items ci
    join public.product_variants pv on pv.id = ci.variant_id and pv.is_active = true
    join public.products p on p.id = pv.product_id and p.status = 'active'
    join public.tax_rates tr on tr.tax_profile_id = p.tax_profile_id
      and tr.is_active = true
      and tr.effective_from <= current_date
      and (tr.effective_to is null or tr.effective_to >= current_date)
    join public.tax_components tc on tc.id = tr.tax_component_id and tc.is_active = true
    where ci.cart_id = v_cart_id
      and (
        (v_intrastate and tc.code in ('CGST', 'SGST'))
        or (not v_intrastate and tc.code = 'IGST')
      )
  )
  select
    coalesce(sum(line_tax_amount), 0),
    count(*) > 0,
    coalesce(jsonb_agg(jsonb_build_object(
      'componentCode', component_code,
      'componentName', component_name,
      'ratePercent', rate_percent,
      'taxableAmount', taxable_amount,
      'taxAmount', line_tax_amount
    )), '[]'::jsonb)
  into v_tax, v_tax_configured, v_tax_lines
  from line_tax;

  return jsonb_build_object(
    'items', v_items_json,
    'subtotal', v_subtotal,
    'discount', v_discount,
    'couponValid', v_coupon_valid,
    'couponCode', v_applied_code,
    'couponReason', v_coupon_reason,
    'shipping', v_shipping,
    'shippingNote', v_shipping_note,
    'tax', v_tax,
    'taxConfigured', v_tax_configured,
    'taxLines', v_tax_lines,
    'total', round(greatest(0, v_subtotal - v_discount) + v_shipping + v_tax, 2),
    'hasUnavailableItems', coalesce(v_has_unavailable, false)
  );
end;
$$;

revoke all on function public.preview_storefront_checkout(uuid, text) from public;
grant execute on function public.preview_storefront_checkout(uuid, text) to authenticated;

create or replace function public.place_storefront_order(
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
  v_customer public.customer_profiles;
  v_addr public.customer_addresses;
  v_cart_id uuid;
  v_existing_order public.orders;
  v_order_id uuid;
  v_order_number text;
  v_preview jsonb;
  v_subtotal numeric(12,2);
  v_discount numeric(12,2);
  v_shipping numeric(12,2);
  v_tax numeric(12,2);
  v_total numeric(12,2);
  v_applied_code text;
  v_coupon_id uuid;
  v_store_name text := 'ANEXIA';
  v_gst_status text := 'pending_verification';
  v_reg_state text := '';
  v_location_id uuid;
  v_stock record;
  v_item record;
  v_line_count integer := 0;
  v_before integer;
  v_after integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in required to place an order';
  end if;

  v_customer := public.ensure_customer_profile(null, null);

  if trim(coalesce(p_idempotency_key, '')) <> '' then
    select * into v_existing_order
      from public.orders
     where customer_id = v_customer.id
       and idempotency_key = trim(p_idempotency_key)
     limit 1;
    if found then
      return jsonb_build_object(
        'orderNumber', v_existing_order.order_number,
        'orderStatus', v_existing_order.order_status,
        'paymentStatus', v_existing_order.payment_status,
        'fulfilmentStatus', v_existing_order.fulfilment_status,
        'totalAmount', v_existing_order.total_amount,
        'currency', v_existing_order.currency,
        'createdAt', v_existing_order.created_at
      );
    end if;
  end if;

  select * into v_addr
    from public.customer_addresses
   where id = p_address_id and customer_id = v_customer.id;
  if not found then
    raise exception 'Selected delivery address was not found';
  end if;

  select id into v_cart_id from public.carts where customer_id = v_customer.id;
  if v_cart_id is null then
    raise exception 'Your bag is empty';
  end if;

  select id into v_location_id
    from public.inventory_locations
   where is_active = true
   order by is_default desc, created_at asc
   limit 1;
  if v_location_id is null then
    raise exception 'No active inventory location configured';
  end if;

  -- Lock & validate coupon row if supplied
  if trim(coalesce(p_coupon_code, '')) <> '' then
    select id into v_coupon_id
      from public.coupons
     where upper(code) = upper(trim(p_coupon_code))
       and is_active = true
     for update;
  end if;

  v_preview := public.preview_storefront_checkout(p_address_id, p_coupon_code);
  if (v_preview ->> 'hasUnavailableItems')::boolean then
    raise exception 'One or more items in your bag are out of stock or inactive';
  end if;

  v_subtotal := (v_preview ->> 'subtotal')::numeric(12,2);
  v_discount := (v_preview ->> 'discount')::numeric(12,2);
  v_shipping := (v_preview ->> 'shipping')::numeric(12,2);
  v_tax := (v_preview ->> 'tax')::numeric(12,2);
  v_total := (v_preview ->> 'total')::numeric(12,2);
  v_applied_code := nullif(v_preview ->> 'couponCode', '');

  if trim(coalesce(p_coupon_code, '')) <> '' and v_applied_code is null then
    raise exception '%', coalesce(v_preview ->> 'couponReason', 'Invalid coupon');
  end if;

  -- Verify cart lines exist & atomically lock/deduct stock in deterministic variant order
  v_order_number := 'ALR-' || to_char(timezone('utc', now()), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  for v_item in
    select
      ci.variant_id,
      ci.quantity,
      pv.sku,
      pv.label as variant_label,
      pv.mrp,
      public.effective_variant_price(pv) as unit_price,
      p.id as product_id,
      p.name as product_name
    from public.cart_items ci
    join public.product_variants pv on pv.id = ci.variant_id
    join public.products p on p.id = pv.product_id
    where ci.cart_id = v_cart_id
      and p.status = 'active'
      and pv.is_active = true
    order by ci.variant_id
  loop
    v_line_count := v_line_count + 1;

    select * into v_stock
      from public.inventory_stock
     where variant_id = v_item.variant_id
       and location_id = v_location_id
     for update;

    if not found or (v_stock.quantity_on_hand - v_stock.quantity_reserved) < v_item.quantity then
      raise exception 'Insufficient stock for % (%)', v_item.product_name, v_item.variant_label;
    end if;

    v_before := v_stock.quantity_on_hand;
    v_after := v_before - v_item.quantity;

    update public.inventory_stock
       set quantity_on_hand = v_after
     where id = v_stock.id;

    insert into public.inventory_movements (
      variant_id, location_id, movement_type, quantity_delta,
      balance_before, balance_after, reference_type, reference_id, notes, actor_user_id
    )
    values (
      v_item.variant_id, v_location_id, 'sale_allocation', -v_item.quantity,
      v_before, v_after, 'order', v_order_number, 'Storefront order allocation', auth.uid()
    );

    if v_stock.low_stock_threshold is not null and v_after <= v_stock.low_stock_threshold then
      insert into public.admin_notifications (title, message, severity, entity_type, entity_id)
      values (
        format('Low stock alert: %s', v_item.sku),
        format('SKU %s balance dropped to %s after order %s.', v_item.sku, v_after, v_order_number),
        'warning',
        'product_variant',
        v_item.variant_id::text
      );
    end if;
  end loop;

  if v_line_count = 0 then
    raise exception 'Your bag has no purchasable items';
  end if;

  select store_name into v_store_name from public.store_settings where id = 1;
  select gst_registration_status, registered_state
    into v_gst_status, v_reg_state
    from public.invoice_settings where id = 1;

  insert into public.orders (
    order_number, customer_id, customer_email_snapshot, customer_name_snapshot, customer_phone_snapshot,
    currency, order_status, payment_status, fulfilment_status,
    subtotal_amount, discount_amount, shipping_amount, tax_amount, total_amount,
    coupon_code_snapshot, business_snapshot, idempotency_key
  )
  values (
    v_order_number, v_customer.id, v_customer.email,
    coalesce(nullif(v_customer.full_name, ''), v_addr.recipient_name),
    coalesce(nullif(v_addr.phone, ''), v_customer.phone),
    'INR', 'pending_confirmation', 'not_integrated', 'unfulfilled',
    v_subtotal, v_discount, v_shipping, v_tax, v_total,
    v_applied_code,
    jsonb_build_object(
      'storeName', v_store_name,
      'gstRegistrationStatus', v_gst_status,
      'registeredState', v_reg_state
    ),
    nullif(trim(coalesce(p_idempotency_key, '')), '')
  )
  returning id into v_order_id;

  insert into public.order_address_snapshots (
    order_id, address_type, recipient_name, phone, line1, line2, city, state, postal_code, country_code
  )
  values (
    v_order_id, 'shipping', v_addr.recipient_name, v_addr.phone,
    v_addr.line1, v_addr.line2, v_addr.city, v_addr.state, v_addr.postal_code, v_addr.country_code
  );

  insert into public.order_items (
    order_id, product_id, variant_id, product_name_snapshot, variant_label_snapshot, sku_snapshot,
    quantity, unit_price_snapshot, mrp_snapshot, discount_amount, tax_amount, line_total
  )
  select
    v_order_id,
    p.id,
    pv.id,
    p.name,
    pv.label,
    pv.sku,
    ci.quantity,
    public.effective_variant_price(pv),
    pv.mrp,
    0,
    0,
    round(public.effective_variant_price(pv) * ci.quantity, 2)
  from public.cart_items ci
  join public.product_variants pv on pv.id = ci.variant_id
  join public.products p on p.id = pv.product_id
  where ci.cart_id = v_cart_id;

  insert into public.order_tax_lines (order_id, component_code, component_name, rate_percent, taxable_amount, tax_amount)
  select
    v_order_id,
    tl ->> 'componentCode',
    tl ->> 'componentName',
    (tl ->> 'ratePercent')::numeric(6,4),
    (tl ->> 'taxableAmount')::numeric(12,2),
    (tl ->> 'taxAmount')::numeric(12,2)
  from jsonb_array_elements(coalesce(v_preview -> 'taxLines', '[]'::jsonb)) tl;

  if v_applied_code is not null and v_coupon_id is not null then
    update public.coupons set used_count = used_count + 1 where id = v_coupon_id;
    insert into public.coupon_redemptions (coupon_id, order_id, customer_id, discount_applied)
    values (v_coupon_id, v_order_id, v_customer.id, v_discount);
  end if;

  insert into public.order_events (order_id, from_status, to_status, note, actor_user_id)
  values (
    v_order_id, null, 'pending_confirmation',
    'Order placed via storefront (payment gateway pending integration).',
    auth.uid()
  );

  insert into public.admin_notifications (title, message, severity, entity_type, entity_id)
  values (
    format('New storefront order: %s', v_order_number),
    format('Order %s placed for INR %s (payment not integrated).', v_order_number, v_total),
    'info',
    'order',
    v_order_id::text
  );

  delete from public.cart_items where cart_id = v_cart_id;

  return jsonb_build_object(
    'orderNumber', v_order_number,
    'orderStatus', 'pending_confirmation',
    'paymentStatus', 'not_integrated',
    'fulfilmentStatus', 'unfulfilled',
    'totalAmount', v_total,
    'currency', 'INR',
    'createdAt', timezone('utc', now())
  );
end;
$$;

revoke all on function public.place_storefront_order(uuid, text, text) from public;
grant execute on function public.place_storefront_order(uuid, text, text) to authenticated;

-- Customer-safe order list & detail RPCs (explicitly exclude admin_notes / internal data)
create or replace function public.list_customer_orders()
returns table (
  order_number text,
  order_status public.order_status,
  payment_status public.payment_status,
  fulfilment_status public.fulfilment_status,
  subtotal_amount numeric(12,2),
  discount_amount numeric(12,2),
  shipping_amount numeric(12,2),
  tax_amount numeric(12,2),
  total_amount numeric(12,2),
  currency char(3),
  coupon_code_snapshot text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    o.order_number, o.order_status, o.payment_status, o.fulfilment_status,
    o.subtotal_amount, o.discount_amount, o.shipping_amount, o.tax_amount, o.total_amount,
    o.currency, o.coupon_code_snapshot, o.created_at
  from public.orders o
  where o.customer_id = public.current_customer_profile_id()
  order by o.created_at desc;
$$;

revoke all on function public.list_customer_orders() from public;
grant execute on function public.list_customer_orders() to authenticated;

create or replace function public.get_customer_order_detail(p_order_number text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_customer_id uuid := public.current_customer_profile_id();
  v_order public.orders;
begin
  if v_customer_id is null then
    raise exception 'Authentication required';
  end if;

  select * into v_order
    from public.orders
   where customer_id = v_customer_id
     and upper(order_number) = upper(trim(coalesce(p_order_number, '')))
   limit 1;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'orderNumber', v_order.order_number,
    'orderStatus', v_order.order_status,
    'paymentStatus', v_order.payment_status,
    'fulfilmentStatus', v_order.fulfilment_status,
    'subtotalAmount', v_order.subtotal_amount,
    'discountAmount', v_order.discount_amount,
    'shippingAmount', v_order.shipping_amount,
    'taxAmount', v_order.tax_amount,
    'totalAmount', v_order.total_amount,
    'currency', v_order.currency,
    'couponCode', v_order.coupon_code_snapshot,
    'createdAt', v_order.created_at,
    'address', (
      select jsonb_build_object(
        'recipientName', s.recipient_name,
        'phone', s.phone,
        'line1', s.line1,
        'line2', s.line2,
        'city', s.city,
        'state', s.state,
        'postalCode', s.postal_code,
        'countryCode', s.country_code
      )
      from public.order_address_snapshots s
      where s.order_id = v_order.id and s.address_type = 'shipping'
      limit 1
    ),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', oi.id,
        'productId', oi.product_id,
        'variantId', oi.variant_id,
        'productName', oi.product_name_snapshot,
        'variantLabel', oi.variant_label_snapshot,
        'sku', oi.sku_snapshot,
        'quantity', oi.quantity,
        'unitPrice', oi.unit_price_snapshot,
        'mrp', oi.mrp_snapshot,
        'lineTotal', oi.line_total
      ))
      from public.order_items oi
      where oi.order_id = v_order.id
    ), '[]'::jsonb),
    'taxLines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'componentCode', tl.component_code,
        'componentName', tl.component_name,
        'ratePercent', tl.rate_percent,
        'taxableAmount', tl.taxable_amount,
        'taxAmount', tl.tax_amount
      ))
      from public.order_tax_lines tl
      where tl.order_id = v_order.id
    ), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', oe.id,
        'fromStatus', oe.from_status,
        'toStatus', oe.to_status,
        'note', oe.note,
        'createdAt', oe.created_at
      ) order by oe.created_at asc)
      from public.order_events oe
      where oe.order_id = v_order.id
    ), '[]'::jsonb),
    'shipments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', sh.id,
        'carrierName', sh.carrier_name,
        'trackingNumber', sh.tracking_number,
        'trackingUrl', sh.tracking_url,
        'status', sh.status,
        'dispatchedAt', sh.dispatched_at,
        'deliveredAt', sh.delivered_at
      ) order by sh.created_at asc)
      from public.shipments sh
      where sh.order_id = v_order.id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.get_customer_order_detail(text) from public;
grant execute on function public.get_customer_order_detail(text) to authenticated;
