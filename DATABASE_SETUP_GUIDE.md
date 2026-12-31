# ANEXIA — Manual Supabase Database Setup Guide

> **Deployment Status:** `database_setup.sql` has been authored and statically reviewed locally. It has **NOT** been executed against any hosted Supabase project. Execute the steps below manually in your own Supabase Dashboard.

---

## 1. Execution Steps (Owner Runs Manually)

1. **Select / Create Supabase Project:** Open your Supabase Dashboard and select the target **fresh** ANEXIA project (staging or production).
2. **Backup (if existing data):** If the project is not empty, take a database backup before running SQL.
3. **Open SQL Editor:** In Supabase Dashboard, go to **SQL Editor** -> **New query**.
4. **Paste `database_setup.sql`:** Open [database_setup.sql](./database_setup.sql) from the repository root, copy its entire contents, and paste into the SQL Editor.
5. **Execute & Inspect:** Click **Run**. Verify there are no errors.
6. **Review Verification Output:** Section 23 of `database_setup.sql` runs read-only verification queries returning:
   - `pg_tables` confirming `rls_enabled = true` on all `public` tables (`46` tables).
   - `storage.buckets` confirming `product-media`, `brand-assets`, `content-media`, and `admin-private`.
   - `admin_roles` permission counts and seeded `categories` hierarchy (`Face Care`, `Body Care`, `Lip Care`, `Gift Sets` + 11 subcategories).

---

## 2. Bootstrap Initial Owner Admin User (No Hard-Coded Credentials)

1. In Supabase Dashboard, go to **Authentication** -> **Users** -> **Add user** -> **Create new user**.
2. Enter the owner's email and a strong password, and copy the created user's **UUID**.
3. Open a new SQL Editor query and run (replacing placeholders with your real Auth user UUID, email, and name):

```sql
select public.bootstrap_owner_admin(
  '00000000-0000-0000-0000-000000000000'::uuid,
  'owner@yourdomain.com',
  'ANEXIA Owner'
);
```

*(Note: `bootstrap_owner_admin` has `EXECUTE` revoked from `anon` and `authenticated`, so it can only be invoked from the privileged SQL Editor / `service_role`.)*

---

## 3. Standalone Read-Only Verification Queries

Run any time in SQL Editor to verify schema integrity:

```sql
-- 1. Verify every public table has RLS enabled
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;

-- 2. Inspect RLS policies
select tablename, policyname, cmd, roles
from pg_policies
where schemaname in ('public', 'storage')
order by schemaname, tablename, policyname;

-- 3. Inspect updated_at & cycle-guard triggers
select event_object_table, trigger_name, event_manipulation
from information_schema.triggers
where trigger_schema = 'public'
order by event_object_table, trigger_name;

-- 4. Inspect security functions
select routine_name, security_type
from information_schema.routines
where routine_schema = 'public'
order by routine_name;

-- 5. Verify inventory ledger vs stock balance reconciliation (should return 0 rows)
select s.variant_id, s.location_id, s.quantity_on_hand, coalesce(sum(m.quantity_delta), 0) as ledger_sum
from public.inventory_stock s
left join public.inventory_movements m
  on m.variant_id = s.variant_id and m.location_id = s.location_id
group by s.variant_id, s.location_id, s.quantity_on_hand
having s.quantity_on_hand <> coalesce(sum(m.quantity_delta), 0);
```

---

## 4. Supabase Dashboard-Only Settings (Not Supported via SQL)

Configure manually in Supabase Dashboard:
1. **Authentication -> Providers -> Email:** Confirm Email provider is enabled; **disable public Admin self-registration** (keep **Confirm email** enabled; never grant admin rows on signup).
2. **Authentication -> URL Configuration:** Set **Site URL** (e.g., `http://localhost:5173` for dev or your HTTPS Admin domain) and add allowed **Redirect URLs**.
3. **Authentication -> Password Security & Rate Limits:** Enforce minimum password length (>= 8) and email rate limits.
4. **Storage -> Settings:** Confirm global upload limits align with bucket limits (`5 MB` public media, `10 MB` `admin-private`).
5. **Backups:** Enable automated daily database backups / Point-in-Time Recovery (PITR) on paid plans.

---

## 5. Local Frontend Environment Setup

Create `.env` at the repository root (copy from `.env.example`, **never commit `.env`**):

```env
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<your-public-publishable-key>
VITE_APP_NAME=ANEXIA
VITE_APP_ENV=development
```

- Never put `SUPABASE_SERVICE_ROLE_KEY` or database passwords in `.env` or any `VITE_*` variable.
- Start the Admin app locally: `npm run dev` -> open `/admin` and sign in with your bootstrapped owner Auth credentials.
