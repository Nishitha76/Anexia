# ANEXIA — Phase 2 Database Setup Guide

> **Deployment Status:** `supabase/migrations/202612040001_phase2_storefront.sql` is **prepared and locally validated**. It has **NOT** been executed against your hosted Supabase project yet.

## 1. Apply the Phase 2 Migration Manually
1. Ensure Phase 1 (`database_setup.sql`) is already applied in your Supabase project.
2. Open Supabase Dashboard → **SQL Editor** → **New query**.
3. Copy the entire contents of [supabase/migrations/202612040001_phase2_storefront.sql](./supabase/migrations/202612040001_phase2_storefront.sql) and click **Run**.

## 2. Verify with Read-Only Queries
Run in SQL Editor after executing the migration:

```sql
-- Verify new tables exist with RLS enabled
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename in ('carts', 'cart_items', 'wishlists')
order by tablename;

-- Verify Phase 2 storefront RPCs exist
select routine_name, security_type
from information_schema.routines
where routine_schema = 'public'
  and routine_name in (
    'current_customer_profile_id',
    'ensure_customer_profile',
    'effective_variant_price',
    'get_storefront_settings',
    'get_storefront_variant_availability',
    'validate_storefront_coupon',
    'submit_storefront_review',
    'delete_own_pending_review',
    'preview_storefront_checkout',
    'place_storefront_order',
    'list_customer_orders',
    'get_customer_order_detail'
  )
order by routine_name;
```

## 3. Rollback / Forward-Fix Notes
- The migration is purely additive (`IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `CREATE OR REPLACE`).
- All Phase 1 `is_active_admin()` and `has_admin_permission()` RLS policies remain untouched.
- If you mark a coupon as visible on the customer Offers/Storefront strip, set `is_public = true` on that row in `public.coupons`.
