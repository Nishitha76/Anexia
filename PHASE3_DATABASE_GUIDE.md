# ANEXIA — Phase 3 Database & Edge Function Guide

> **Execution Notice:** The Phase 3 SQL migration (`supabase/migrations/202612040002_phase3_staff_system.sql`) and Edge Function (`supabase/functions/admin-invite-staff/index.ts`) are **prepared and locally verified in the repository ONLY**. They have **not** been executed against your hosted Supabase project.

---

## 1. Prerequisites
Ensure both previous SQL scripts have been executed in your hosted Supabase SQL Editor:
1. [database_setup.sql](./database_setup.sql) (Phase 1)
2. [202612040001_phase2_storefront.sql](./supabase/migrations/202612040001_phase2_storefront.sql) (Phase 2)

---

## 2. Step 1 — Run the Additive Phase 3 SQL Migration
1. Open your Supabase Dashboard → **SQL Editor** → **New query**.
2. Paste the full contents of [202612040002_phase3_staff_system.sql](./supabase/migrations/202612040002_phase3_staff_system.sql).
3. Run the query and verify **zero SQL errors**.

### What this migration adds cleanly (non-destructive)
- **Enums:** `staff_account_status`, `staff_task_status`, `staff_task_priority`.
- **Tables:**
  - `public.staff_profiles` (1:1 with `admin_profiles`; tracks `account_status`, `department`, `job_title`, `phone`, `employee_code`, timestamps, `status_reason`; automatically backfills existing `owner_admin`).
  - `public.user_permission_overrides` (`grant` / `deny` per-user overrides; deny always overrides role grant; blocks `staff.manage`, `tax.manage`, `settings.manage`).
  - `public.staff_tasks` (assignable operational tasks with `staff_create_task` & `staff_update_task` RPCs).
- **Columns:** `orders.assigned_staff_id`, `shipments.assigned_staff_id`, `admin_notifications.target_user_id`, `admin_notifications.target_permission`.
- **Starter Roles & Permissions:**
  - `operations_manager`
  - `order_processor`
  - `inventory_staff`
  - `support_staff`
  - `dispatch_staff`
- **Security Hardening & Scoped RPCs:**
  - Updates `is_active_admin()` and `has_admin_permission(text)` so suspended/deactivated/invited users are immediately denied and `deny` overrides always win.
  - Adds `resolve_my_staff_context()`, `staff_update_own_profile()`, `admin_manage_staff_member()`, `admin_set_permission_override()`, `staff_list_assignees()`, `staff_list_operational_orders()`, `staff_assign_order()`, `staff_transition_order()`, `staff_list_shipments()`, `staff_update_shipment()`, `staff_list_support_enquiries()`, `staff_assign_support_enquiry()`, `staff_update_support_enquiry()`, `staff_create_task()`, `staff_update_task()`, `staff_work_summary()`.
  - Adds `audit.view_own` RLS on `audit_logs`, restricts `admin_notifications` to targeted recipients, and restricts `admin-private` Storage bucket access to privileged Admins only.

---

## 3. Step 2 — Deploy Optional `admin-invite-staff` Edge Function (Recommended)
To create staff login accounts directly with initial passwords, send Supabase Auth invitations, resend invites, reset access/passwords, and revoke active refresh tokens immediately on suspend/deactivate from `/admin/staff`:

```bash
supabase functions deploy admin-invite-staff
```

Supported Edge Function actions (all strictly gated by caller JWT + `has_admin_permission('staff.manage')`):
- `create` — creates confirmed Supabase Auth user with initial password, `admin_profiles`, `staff_profiles`, non-owner starter roles, and `audit_logs` entry.
- `invite` — invites via `auth.admin.inviteUserByEmail`, creates `admin_profiles` + `staff_profiles`, assigns starter roles, and logs.
- `resend_invite` — resends the Auth invitation email for pending `invited` staff.
- `reset_access` — revokes active sessions (`auth.admin.signOut`) and sends a password recovery link.
- `set_status` — updates account status via `admin_manage_staff_member` and revokes active tokens when suspended/deactivated.

Supabase Edge Functions automatically receive `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in Deno runtime (`Deno.env.get(...)`). **Never** copy `SUPABASE_SERVICE_ROLE_KEY` into `.env`, `.env.local`, or browser code.

> **Fallback without CLI / Edge Function:** `/admin/staff` also provides **Link / Provision Existing Auth User (UUID)** backed by `admin_manage_staff_member`, allowing you to create a user in **Supabase Dashboard → Authentication → Users** and provision their staff profile, status, role, and overrides directly via SQL RPC.

---

## 4. Verification Queries (Run in Supabase SQL Editor)
```sql
select tablename, rowsecurity as rls_enabled
from pg_tables
where schemaname = 'public'
  and tablename in ('staff_profiles', 'user_permission_overrides', 'staff_tasks')
order by tablename;

select r.key, count(rp.permission_key) as permission_count
from public.admin_roles r
left join public.admin_role_permissions rp on rp.role_id = r.id
group by r.key
order by r.key;
```
