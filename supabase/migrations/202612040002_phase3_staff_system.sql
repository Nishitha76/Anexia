-- ============================================================================
-- ANEXIA — Phase 3 Staff Panel & Management System Additive Migration
-- ============================================================================
-- Purpose: Add Phase 3 operational staff profiles, per-user permission
--          overrides (deny-overrides-grant), staff tasks, order/shipment
--          assignment, targeted notifications, least-privilege starter roles,
--          masked PII / transition-restricted RPCs, and tightened RLS/Storage.
-- Prerequisite: Phase 1 (database_setup.sql) and Phase 2
--               (202612040001_phase2_storefront.sql) schemas applied.
-- Execution: Prepared and locally validated ONLY; do NOT claim hosted execution
--            until manually run in Supabase SQL Editor.
-- Rerun safety: Guarded enum creation, IF NOT EXISTS, ADD COLUMN IF NOT EXISTS,
--               CREATE OR REPLACE FUNCTION, and DROP POLICY IF EXISTS.
-- ============================================================================

-- ============================================================================
-- SECTION 1: ADDITIVE ENUMS, TABLES & COLUMNS
-- ============================================================================
do $$
begin
  if not exists (select 1 from pg_type where typname = 'staff_account_status') then
    create type public.staff_account_status as enum ('invited', 'active', 'suspended', 'deactivated');
  end if;
  if not exists (select 1 from pg_type where typname = 'staff_task_status') then
    create type public.staff_task_status as enum ('pending', 'in_progress', 'completed', 'cancelled');
  end if;
  if not exists (select 1 from pg_type where typname = 'staff_task_priority') then
    create type public.staff_task_priority as enum ('low', 'normal', 'high', 'urgent');
  end if;
end
$$;

create table if not exists public.staff_profiles (
  user_id uuid primary key references public.admin_profiles(user_id) on delete cascade,
  account_status public.staff_account_status not null default 'active',
  department text not null default '',
  job_title text not null default '',
  phone text not null default '',
  employee_code text not null default '',
  invited_by uuid references auth.users(id) on delete set null,
  invited_at timestamptz,
  activated_at timestamptz,
  suspended_at timestamptz,
  deactivated_at timestamptz,
  status_reason text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- Backfill existing active/inactive admin_profiles into staff_profiles 1:1
insert into public.staff_profiles (user_id, account_status, department, job_title, activated_at)
select
  ap.user_id,
  case when ap.is_active then 'active'::public.staff_account_status else 'deactivated'::public.staff_account_status end,
  'Executive',
  'Administrator',
  case when ap.is_active then ap.created_at else null end
from public.admin_profiles ap
on conflict (user_id) do nothing;

create table if not exists public.user_permission_overrides (
  user_id uuid not null references public.admin_profiles(user_id) on delete cascade,
  permission_key text not null references public.admin_permissions(key) on delete cascade,
  effect text not null check (effect in ('grant', 'deny')),
  reason text not null default '',
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, permission_key),
  constraint chk_override_restricted_keys check (
    permission_key not in ('staff.manage', 'tax.manage', 'settings.manage')
  )
);

create table if not exists public.staff_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  priority public.staff_task_priority not null default 'normal',
  status public.staff_task_status not null default 'pending',
  assigned_to uuid references public.admin_profiles(user_id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  entity_type text not null default '',
  entity_id text not null default '',
  due_at timestamptz,
  completed_at timestamptz,
  completion_note text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.orders
  add column if not exists assigned_staff_id uuid references public.admin_profiles(user_id) on delete set null;

alter table public.shipments
  add column if not exists assigned_staff_id uuid references public.admin_profiles(user_id) on delete set null;

alter table public.admin_notifications
  add column if not exists target_user_id uuid references public.admin_profiles(user_id) on delete cascade;

alter table public.admin_notifications
  add column if not exists target_permission text not null default '';

create index if not exists idx_orders_assigned_staff on public.orders (assigned_staff_id);
create index if not exists idx_shipments_assigned_staff on public.shipments (assigned_staff_id);
create index if not exists idx_support_assigned_to on public.support_enquiries (assigned_to);
create index if not exists idx_staff_tasks_assigned on public.staff_tasks (assigned_to, status);
create index if not exists idx_admin_notifications_target on public.admin_notifications (target_user_id);

drop trigger if exists trg_staff_profiles_updated_at on public.staff_profiles;
create trigger trg_staff_profiles_updated_at
  before update on public.staff_profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_user_permission_overrides_updated_at on public.user_permission_overrides;
create trigger trg_user_permission_overrides_updated_at
  before update on public.user_permission_overrides
  for each row execute function public.set_updated_at();

drop trigger if exists trg_staff_tasks_updated_at on public.staff_tasks;
create trigger trg_staff_tasks_updated_at
  before update on public.staff_tasks
  for each row execute function public.set_updated_at();

alter table public.staff_profiles enable row level security;
alter table public.user_permission_overrides enable row level security;
alter table public.staff_tasks enable row level security;

-- ============================================================================
-- SECTION 2: PHASE 3 GRANULAR PERMISSIONS & LEAST-PRIVILEGE STARTER ROLES
-- ============================================================================
insert into public.admin_permissions (key, module, description) values
  ('staff.dashboard.view', 'staff', 'Access the dedicated /staff operational workspace'),
  ('orders.view_assigned', 'orders', 'View operational packing/dispatch order queues without store financial totals'),
  ('orders.update_fulfilment', 'orders', 'Advance operational fulfilment stages without cancellations or refunds'),
  ('orders.assign', 'orders', 'Assign operational orders and shipments to staff members'),
  ('shipments.view', 'shipping', 'View shipment status and tracking timelines'),
  ('shipments.dispatch', 'shipping', 'Update manual shipment carrier/tracking and mark dispatches without editing shipping rules'),
  ('support.view_assigned', 'support', 'View assigned and open support enquiries with scoped PII'),
  ('support.assign', 'support', 'Assign support enquiries to support staff'),
  ('tasks.view_own', 'tasks', 'View and update status of operational tasks assigned to self'),
  ('tasks.manage', 'tasks', 'Create, assign, and manage operational staff tasks'),
  ('audit.view_own', 'audit', 'View own recorded staff activity entries'),
  ('reports.view_operational', 'reports', 'View team operational queue counts without revenue or CSV export access')
on conflict (key) do nothing;

insert into public.admin_roles (key, name, description, is_system) values
  ('operations_manager', 'Operations Manager', 'Coordinate order packing, manual dispatch, stock levels, support assignment, and operational tasks (no pricing, tax, staff, or revenue export access)', true),
  ('order_processor', 'Order Processor', 'Pack confirmed orders, inspect stock availability, and complete assigned fulfilment tasks', true),
  ('inventory_staff', 'Inventory Staff', 'Inspect stock balances and record audited stock adjustments at assigned warehouses', true),
  ('support_staff', 'Support Staff', 'Handle assigned customer support enquiries and view linked non-financial order/shipment status', true),
  ('dispatch_staff', 'Dispatch Staff', 'Prepare and dispatch packed orders and update manual shipment tracking numbers', true)
on conflict (key) do nothing;

insert into public.admin_role_permissions (role_id, permission_key)
select r.id, p.key
from public.admin_roles r
join public.admin_permissions p on (
  r.key = 'owner_admin'
  or (
    r.key = 'operations_manager' and p.key in (
      'staff.dashboard.view', 'orders.view_assigned', 'orders.update_fulfilment', 'orders.assign',
      'shipments.view', 'shipments.dispatch', 'inventory.view', 'inventory.adjust',
      'support.view_assigned', 'support.assign', 'tasks.view_own', 'tasks.manage',
      'audit.view_own', 'reports.view_operational'
    )
  )
  or (
    r.key = 'order_processor' and p.key in (
      'staff.dashboard.view', 'orders.view_assigned', 'orders.update_fulfilment',
      'shipments.view', 'inventory.view', 'tasks.view_own', 'audit.view_own'
    )
  )
  or (
    r.key = 'inventory_staff' and p.key in (
      'staff.dashboard.view', 'inventory.view', 'inventory.adjust',
      'tasks.view_own', 'audit.view_own'
    )
  )
  or (
    r.key = 'support_staff' and p.key in (
      'staff.dashboard.view', 'support.view_assigned', 'shipments.view',
      'tasks.view_own', 'audit.view_own'
    )
  )
  or (
    r.key = 'dispatch_staff' and p.key in (
      'staff.dashboard.view', 'orders.view_assigned', 'shipments.view', 'shipments.dispatch',
      'tasks.view_own', 'audit.view_own'
    )
  )
)
on conflict do nothing;

-- ============================================================================
-- SECTION 3: CORE IDENTITY, OVERRIDE-AWARE RBAC & PII MASKING HELPERS
-- ============================================================================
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
    left join public.staff_profiles sp on sp.user_id = ap.user_id
    where ap.user_id = auth.uid()
      and ap.is_active = true
      and coalesce(sp.account_status, 'active'::public.staff_account_status) = 'active'::public.staff_account_status
  );
$$;

create or replace function public.has_admin_permission(p_permission text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_active boolean := false;
  v_is_owner boolean := false;
  v_override text;
begin
  if v_uid is null or coalesce(trim(p_permission), '') = '' then
    return false;
  end if;

  select exists (
    select 1
    from public.admin_profiles ap
    left join public.staff_profiles sp on sp.user_id = ap.user_id
    where ap.user_id = v_uid
      and ap.is_active = true
      and coalesce(sp.account_status, 'active'::public.staff_account_status) = 'active'::public.staff_account_status
  ) into v_active;

  if not v_active then
    return false;
  end if;

  select exists (
    select 1
    from public.admin_user_roles ur
    join public.admin_roles r on r.id = ur.role_id
    where ur.user_id = v_uid
      and r.key = 'owner_admin'
  ) into v_is_owner;

  if v_is_owner then
    return true;
  end if;

  select upo.effect
    into v_override
    from public.user_permission_overrides upo
   where upo.user_id = v_uid
     and upo.permission_key = p_permission;

  -- Deny overrides always take precedence over role grants
  if v_override = 'deny' then
    return false;
  end if;

  -- Privileged keys can never be granted via overrides
  if v_override = 'grant' and p_permission not in ('staff.manage', 'tax.manage', 'settings.manage') then
    return true;
  end if;

  return exists (
    select 1
    from public.admin_user_roles ur
    join public.admin_role_permissions rp on rp.role_id = ur.role_id
    where ur.user_id = v_uid
      and rp.permission_key = p_permission
  );
end;
$$;

create or replace function public.mask_email_for_staff(p_email text)
returns text
language plpgsql
immutable
as $$
declare
  v_clean text := trim(coalesce(p_email, ''));
  v_at integer;
  v_local text;
  v_domain text;
begin
  if v_clean = '' then
    return '';
  end if;
  v_at := position('@' in v_clean);
  if v_at <= 1 then
    return '****';
  end if;
  v_local := left(v_clean, v_at - 1);
  v_domain := substring(v_clean from v_at + 1);
  return left(v_local, least(2, length(v_local))) || '****@' || v_domain;
end;
$$;

create or replace function public.mask_phone_for_staff(p_phone text)
returns text
language plpgsql
immutable
as $$
declare
  v_clean text := regexp_replace(coalesce(p_phone, ''), '\s+', '', 'g');
begin
  if v_clean = '' then
    return '';
  end if;
  if length(v_clean) <= 4 then
    return '****';
  end if;
  return repeat('*', greatest(4, length(v_clean) - 4)) || right(v_clean, 4);
end;
$$;

-- Resolve effective staff/admin session context (denies customer-only users cleanly)
create or replace function public.resolve_my_staff_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.admin_profiles;
  v_staff public.staff_profiles;
  v_roles jsonb;
  v_permissions text[];
  v_overrides jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('authorized', false, 'reason', 'unauthenticated');
  end if;

  select * into v_profile from public.admin_profiles where user_id = v_uid;
  if not found then
    return jsonb_build_object('authorized', false, 'reason', 'not_staff');
  end if;

  select * into v_staff from public.staff_profiles where user_id = v_uid;

  select coalesce(
    jsonb_agg(jsonb_build_object('key', r.key, 'name', r.name) order by r.key),
    '[]'::jsonb
  )
    into v_roles
    from public.admin_user_roles ur
    join public.admin_roles r on r.id = ur.role_id
   where ur.user_id = v_uid;

  select coalesce(
    jsonb_agg(jsonb_build_object('permissionKey', o.permission_key, 'effect', o.effect, 'reason', o.reason) order by o.permission_key),
    '[]'::jsonb
  )
    into v_overrides
    from public.user_permission_overrides o
   where o.user_id = v_uid;

  if not v_profile.is_active or coalesce(v_staff.account_status, 'active'::public.staff_account_status) <> 'active'::public.staff_account_status then
    return jsonb_build_object(
      'authorized', false,
      'reason', 'status_blocked',
      'userId', v_profile.user_id,
      'email', v_profile.email,
      'displayName', v_profile.display_name,
      'isActive', v_profile.is_active,
      'accountStatus', coalesce(v_staff.account_status::text, case when v_profile.is_active then 'active' else 'deactivated' end)
    );
  end if;

  select coalesce(array_agg(p.key order by p.key), array[]::text[])
    into v_permissions
    from public.admin_permissions p
   where public.has_admin_permission(p.key);

  return jsonb_build_object(
    'authorized', true,
    'userId', v_profile.user_id,
    'email', v_profile.email,
    'displayName', v_profile.display_name,
    'isActive', v_profile.is_active,
    'accountStatus', coalesce(v_staff.account_status::text, 'active'),
    'department', coalesce(v_staff.department, ''),
    'jobTitle', coalesce(v_staff.job_title, ''),
    'phone', coalesce(v_staff.phone, ''),
    'employeeCode', coalesce(v_staff.employee_code, ''),
    'roles', v_roles,
    'permissions', coalesce(to_jsonb(v_permissions), '[]'::jsonb),
    'overrides', v_overrides
  );
end;
$$;

revoke all on function public.resolve_my_staff_context() from public;
grant execute on function public.resolve_my_staff_context() to authenticated;

-- Allow active staff/admin to update ONLY own display_name and phone
create or replace function public.staff_update_own_profile(
  p_display_name text,
  p_phone text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := trim(coalesce(p_display_name, ''));
  v_phone text := trim(coalesce(p_phone, ''));
  v_email text;
begin
  if not public.is_active_admin() then
    raise exception 'Forbidden: active staff/admin session required';
  end if;
  if length(v_name) < 2 then
    raise exception 'Display name must be at least 2 characters';
  end if;

  update public.admin_profiles
     set display_name = v_name
   where user_id = v_uid
   returning email into v_email;

  insert into public.staff_profiles (user_id, phone)
  values (v_uid, v_phone)
  on conflict (user_id) do update
    set phone = excluded.phone;

  insert into public.audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, summary)
  values (
    v_uid,
    coalesce(v_email, 'staff'),
    'staff.own_profile_update',
    'staff_profile',
    v_uid::text,
    format('Updated own profile details for %s', coalesce(v_email, v_uid::text))
  );

  return public.resolve_my_staff_context();
end;
$$;

revoke all on function public.staff_update_own_profile(text, text) from public;
grant execute on function public.staff_update_own_profile(text, text) to authenticated;

-- ============================================================================
-- SECTION 4: OWNER STAFF PROVISIONING, STATUS & OVERRIDE RPCS
-- ============================================================================
create or replace function public.admin_manage_staff_member(
  p_target_user_id uuid,
  p_email text,
  p_display_name text,
  p_department text default '',
  p_job_title text default '',
  p_phone text default '',
  p_employee_code text default '',
  p_account_status public.staff_account_status default 'active',
  p_status_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_actor_email text;
  v_clean_email text := lower(trim(coalesce(p_email, '')));
  v_clean_name text := trim(coalesce(p_display_name, ''));
  v_is_owner_target boolean := false;
  v_other_owners integer := 0;
  v_auth_exists boolean := false;
  v_bool_active boolean := (p_account_status = 'active'::public.staff_account_status);
begin
  if not public.has_admin_permission('staff.manage') then
    raise exception 'Forbidden: staff.manage permission required';
  end if;

  if p_target_user_id is null or v_clean_email = '' or length(v_clean_name) < 2 then
    raise exception 'Valid user UUID, email, and display name are required';
  end if;

  select exists (select 1 from auth.users where id = p_target_user_id) into v_auth_exists;
  if not v_auth_exists then
    raise exception 'Auth user UUID % does not exist in auth.users. Invite or create the user in Supabase Auth first.', p_target_user_id;
  end if;

  if not v_bool_active then
    select exists (
      select 1
      from public.admin_user_roles ur
      join public.admin_roles r on r.id = ur.role_id
      where ur.user_id = p_target_user_id and r.key = 'owner_admin'
    ) into v_is_owner_target;

    if v_is_owner_target then
      select count(*) into v_other_owners
      from public.admin_user_roles ur
      join public.admin_roles r on r.id = ur.role_id
      join public.admin_profiles ap on ap.user_id = ur.user_id
      left join public.staff_profiles sp on sp.user_id = ap.user_id
      where r.key = 'owner_admin'
        and ur.user_id <> p_target_user_id
        and ap.is_active = true
        and coalesce(sp.account_status, 'active'::public.staff_account_status) = 'active'::public.staff_account_status;

      if v_other_owners = 0 then
        raise exception 'Cannot suspend or deactivate the sole active owner_admin account';
      end if;
    end if;
  end if;

  insert into public.admin_profiles (user_id, email, display_name, is_active)
  values (p_target_user_id, v_clean_email, v_clean_name, v_bool_active)
  on conflict (user_id) do update
    set email = excluded.email,
        display_name = excluded.display_name,
        is_active = excluded.is_active;

  insert into public.staff_profiles (
    user_id, account_status, department, job_title, phone, employee_code,
    invited_by,
    invited_at,
    activated_at,
    suspended_at,
    deactivated_at,
    status_reason
  )
  values (
    p_target_user_id,
    p_account_status,
    trim(coalesce(p_department, '')),
    trim(coalesce(p_job_title, '')),
    trim(coalesce(p_phone, '')),
    trim(coalesce(p_employee_code, '')),
    v_uid,
    case when p_account_status = 'invited' then timezone('utc', now()) else null end,
    case when p_account_status = 'active' then timezone('utc', now()) else null end,
    case when p_account_status = 'suspended' then timezone('utc', now()) else null end,
    case when p_account_status = 'deactivated' then timezone('utc', now()) else null end,
    trim(coalesce(p_status_reason, ''))
  )
  on conflict (user_id) do update
    set account_status = excluded.account_status,
        department = excluded.department,
        job_title = excluded.job_title,
        phone = excluded.phone,
        employee_code = excluded.employee_code,
        activated_at = case
          when excluded.account_status = 'active' and public.staff_profiles.activated_at is null
            then timezone('utc', now())
          else public.staff_profiles.activated_at
        end,
        suspended_at = case
          when excluded.account_status = 'suspended' then timezone('utc', now())
          when excluded.account_status = 'active' then null
          else public.staff_profiles.suspended_at
        end,
        deactivated_at = case
          when excluded.account_status = 'deactivated' then timezone('utc', now())
          when excluded.account_status = 'active' then null
          else public.staff_profiles.deactivated_at
        end,
        status_reason = excluded.status_reason;

  select coalesce(email, 'owner_admin') into v_actor_email
    from public.admin_profiles where user_id = v_uid;

  insert into public.audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, summary, metadata)
  values (
    v_uid,
    coalesce(v_actor_email, 'owner_admin'),
    'staff.profile_manage',
    'staff_profile',
    p_target_user_id::text,
    format('Updated staff profile %s (status: %s)', v_clean_email, p_account_status::text),
    jsonb_build_object('email', v_clean_email, 'account_status', p_account_status::text, 'department', p_department)
  );

  return jsonb_build_object('userId', p_target_user_id, 'email', v_clean_email, 'accountStatus', p_account_status::text);
end;
$$;

revoke all on function public.admin_manage_staff_member(uuid, text, text, text, text, text, text, public.staff_account_status, text) from public;
grant execute on function public.admin_manage_staff_member(uuid, text, text, text, text, text, text, public.staff_account_status, text) to authenticated;

create or replace function public.admin_set_permission_override(
  p_target_user_id uuid,
  p_permission_key text,
  p_effect text,
  p_reason text default ''
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_actor_email text;
  v_is_owner_target boolean := false;
begin
  if not public.has_admin_permission('staff.manage') then
    raise exception 'Forbidden: staff.manage permission required';
  end if;

  if p_effect not in ('grant', 'deny', 'clear') then
    raise exception 'Override effect must be grant, deny, or clear';
  end if;

  if p_permission_key in ('staff.manage', 'tax.manage', 'settings.manage') then
    raise exception 'Permission % cannot be overridden for security reasons', p_permission_key;
  end if;

  select exists (
    select 1
    from public.admin_user_roles ur
    join public.admin_roles r on r.id = ur.role_id
    where ur.user_id = p_target_user_id and r.key = 'owner_admin'
  ) into v_is_owner_target;

  if v_is_owner_target then
    raise exception 'Cannot apply per-user permission overrides to an owner_admin account';
  end if;

  if p_effect = 'clear' then
    delete from public.user_permission_overrides
     where user_id = p_target_user_id and permission_key = p_permission_key;
  else
    insert into public.user_permission_overrides (user_id, permission_key, effect, reason, updated_by)
    values (p_target_user_id, p_permission_key, p_effect, trim(coalesce(p_reason, '')), v_uid)
    on conflict (user_id, permission_key) do update
      set effect = excluded.effect,
          reason = excluded.reason,
          updated_by = excluded.updated_by;
  end if;

  select coalesce(email, 'owner_admin') into v_actor_email
    from public.admin_profiles where user_id = v_uid;

  insert into public.audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, summary, metadata)
  values (
    v_uid,
    coalesce(v_actor_email, 'owner_admin'),
    'staff.permission_override',
    'user_permission_override',
    p_target_user_id::text,
    format('Set override %s -> %s for %s', p_permission_key, p_effect, p_target_user_id),
    jsonb_build_object('permission_key', p_permission_key, 'effect', p_effect, 'reason', trim(coalesce(p_reason, '')))
  );
end;
$$;

revoke all on function public.admin_set_permission_override(uuid, text, text, text) from public;
grant execute on function public.admin_set_permission_override(uuid, text, text, text) to authenticated;

-- ============================================================================
-- SECTION 5: SCOPED STAFF OPERATIONAL RPCS (MASKED PII & STRICT TRANSITIONS)
-- ============================================================================
create or replace function public.staff_list_assignees()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (
    public.has_admin_permission('orders.assign')
    or public.has_admin_permission('support.assign')
    or public.has_admin_permission('tasks.manage')
    or public.has_admin_permission('staff.manage')
  ) then
    raise exception 'Forbidden: assignment permission required';
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'userId', ap.user_id,
        'displayName', ap.display_name,
        'department', coalesce(sp.department, ''),
        'jobTitle', coalesce(sp.job_title, ''),
        'roles', coalesce((
          select jsonb_agg(r.key order by r.key)
          from public.admin_user_roles ur
          join public.admin_roles r on r.id = ur.role_id
          where ur.user_id = ap.user_id
        ), '[]'::jsonb)
      )
      order by ap.display_name
    )
    from public.admin_profiles ap
    left join public.staff_profiles sp on sp.user_id = ap.user_id
    where ap.is_active = true
      and coalesce(sp.account_status, 'active'::public.staff_account_status) = 'active'::public.staff_account_status
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.staff_list_assignees() from public;
grant execute on function public.staff_list_assignees() to authenticated;

create or replace function public.staff_list_operational_orders()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_can_all_ops boolean := public.has_admin_permission('orders.view') or public.has_admin_permission('orders.assign');
  v_can_dispatch boolean := public.has_admin_permission('shipments.dispatch');
  v_can_customers boolean := public.has_admin_permission('customers.view');
begin
  if not (public.has_admin_permission('orders.view_assigned') or public.has_admin_permission('orders.view')) then
    raise exception 'Forbidden: operational order permission required';
  end if;

  return coalesce((
    select jsonb_agg(row_json order by created_at_ts desc)
    from (
      select
        o.created_at as created_at_ts,
        jsonb_build_object(
          'id', o.id,
          'orderNumber', o.order_number,
          'orderStatus', o.order_status::text,
          'paymentStatus', o.payment_status::text,
          'fulfilmentStatus', o.fulfilment_status::text,
          'assignedStaffId', o.assigned_staff_id,
          'assignedStaffName', assignee.display_name,
          'customerNameDisplay',
            case
              when v_can_customers or o.assigned_staff_id = v_uid or s.assigned_staff_id = v_uid
                then o.customer_name_snapshot
              else left(o.customer_name_snapshot, 1) || '***'
            end,
          'customerEmailMasked', public.mask_email_for_staff(o.customer_email_snapshot),
          'customerPhoneDisplay',
            case
              when v_can_customers or ((o.assigned_staff_id = v_uid or s.assigned_staff_id = v_uid) and o.order_status in ('confirmed', 'packed', 'shipped'))
                then coalesce(nullif(ship_addr.phone, ''), o.customer_phone_snapshot)
              else public.mask_phone_for_staff(coalesce(nullif(ship_addr.phone, ''), o.customer_phone_snapshot))
            end,
          'shippingCity', coalesce(ship_addr.city, ''),
          'shippingState', coalesce(ship_addr.state, ''),
          'shippingPostalCode', coalesce(ship_addr.postal_code, ''),
          'piiRevealed', (
            v_can_customers
            or ((o.assigned_staff_id = v_uid or s.assigned_staff_id = v_uid) and o.order_status in ('confirmed', 'packed', 'shipped'))
          ),
          'shippingAddressRevealed',
            case
              when v_can_customers or ((o.assigned_staff_id = v_uid or s.assigned_staff_id = v_uid) and o.order_status in ('confirmed', 'packed', 'shipped'))
                then jsonb_build_object(
                  'recipientName', coalesce(ship_addr.recipient_name, o.customer_name_snapshot),
                  'phone', coalesce(ship_addr.phone, ''),
                  'line1', coalesce(ship_addr.line1, ''),
                  'line2', coalesce(ship_addr.line2, ''),
                  'city', coalesce(ship_addr.city, ''),
                  'state', coalesce(ship_addr.state, ''),
                  'postalCode', coalesce(ship_addr.postal_code, '')
                )
              else null
            end,
          'internalNotes', case when v_can_all_ops then o.admin_notes else '' end,
          'totalAmount', case when public.has_admin_permission('orders.view') then o.total_amount else null end,
          'itemCount', coalesce((select sum(oi.quantity) from public.order_items oi where oi.order_id = o.id), 0),
          'items', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', oi.id,
                'productName', oi.product_name_snapshot,
                'variantLabel', oi.variant_label_snapshot,
                'sku', oi.sku_snapshot,
                'quantity', oi.quantity
              )
            )
            from public.order_items oi
            where oi.order_id = o.id
          ), '[]'::jsonb),
          'shipmentId', s.id,
          'shipmentStatus', s.status::text,
          'carrierName', coalesce(s.carrier_name, ''),
          'trackingNumber', coalesce(s.tracking_number, ''),
          'createdAt', o.created_at,
          'updatedAt', o.updated_at
        ) as row_json
      from public.orders o
      left join public.admin_profiles assignee on assignee.user_id = o.assigned_staff_id
      left join public.order_address_snapshots ship_addr
        on ship_addr.order_id = o.id and ship_addr.address_type = 'shipping'
      left join lateral (
        select sh.*
        from public.shipments sh
        where sh.order_id = o.id
        order by sh.created_at desc
        limit 1
      ) s on true
      where
        v_can_all_ops
        or (v_can_dispatch and (o.order_status in ('packed', 'shipped') or o.assigned_staff_id = v_uid or s.assigned_staff_id = v_uid))
        or (o.assigned_staff_id = v_uid or (o.assigned_staff_id is null and o.order_status in ('confirmed', 'packed')))
      order by o.created_at desc
      limit 100
    ) q
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.staff_list_operational_orders() from public;
grant execute on function public.staff_list_operational_orders() to authenticated;

create or replace function public.staff_assign_order(
  p_order_id uuid,
  p_staff_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_actor_email text;
  v_order_number text;
  v_staff_name text;
begin
  if not (public.has_admin_permission('orders.assign') or public.has_admin_permission('orders.manage')) then
    raise exception 'Forbidden: orders.assign permission required';
  end if;

  if p_staff_user_id is not null then
    select ap.display_name
      into v_staff_name
      from public.admin_profiles ap
      left join public.staff_profiles sp on sp.user_id = ap.user_id
     where ap.user_id = p_staff_user_id
       and ap.is_active = true
       and coalesce(sp.account_status, 'active'::public.staff_account_status) = 'active'::public.staff_account_status;
    if not found then
      raise exception 'Selected assignee is not an active staff member';
    end if;
  end if;

  update public.orders
     set assigned_staff_id = p_staff_user_id
   where id = p_order_id
   returning order_number into v_order_number;

  if not found then
    raise exception 'Order % not found', p_order_id;
  end if;

  select coalesce(email, 'staff') into v_actor_email
    from public.admin_profiles where user_id = v_uid;

  insert into public.audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, summary)
  values (
    v_uid,
    coalesce(v_actor_email, 'staff'),
    'order.assign',
    'order',
    p_order_id::text,
    format('Assigned order %s to %s', v_order_number, coalesce(v_staff_name, 'Unassigned'))
  );

  if p_staff_user_id is not null and p_staff_user_id <> v_uid then
    insert into public.admin_notifications (
      title, message, severity, entity_type, entity_id, target_user_id
    )
    values (
      format('Order assigned: %s', v_order_number),
      format('Order %s has been assigned to you for operational processing.', v_order_number),
      'info',
      'order',
      p_order_id::text,
      p_staff_user_id
    );
  end if;
end;
$$;

revoke all on function public.staff_assign_order(uuid, uuid) from public;
grant execute on function public.staff_assign_order(uuid, uuid) to authenticated;

create or replace function public.staff_transition_order(
  p_order_id uuid,
  p_next_status public.order_status,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_order public.orders;
  v_prev public.order_status;
  v_can_full_manage boolean := public.has_admin_permission('orders.manage');
  v_can_fulfil boolean := public.has_admin_permission('orders.update_fulfilment');
  v_can_assign boolean := public.has_admin_permission('orders.assign');
  v_can_dispatch boolean := public.has_admin_permission('shipments.dispatch');
  v_has_assigned_shipment boolean := false;
  v_allowed boolean := false;
  v_next_fulfilment public.fulfilment_status;
  v_actor_email text;
begin
  if not (v_can_full_manage or v_can_fulfil or v_can_dispatch) then
    raise exception 'Forbidden: fulfilment permission required';
  end if;

  if v_can_full_manage then
    select * into v_order from public.transition_order_status(p_order_id, p_next_status, p_note);
    return jsonb_build_object(
      'id', v_order.id,
      'orderNumber', v_order.order_number,
      'orderStatus', v_order.order_status::text,
      'fulfilmentStatus', v_order.fulfilment_status::text
    );
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order % not found', p_order_id;
  end if;

  select exists (
    select 1 from public.shipments s where s.order_id = p_order_id and s.assigned_staff_id = v_uid
  ) into v_has_assigned_shipment;

  v_prev := v_order.order_status;

  -- Starter staff roles may ONLY perform confirmed -> packed -> shipped (no cancel/refund/confirm)
  if v_prev = 'confirmed' and p_next_status = 'packed' then
    v_allowed := v_can_fulfil and (v_can_assign or v_order.assigned_staff_id = v_uid or v_order.assigned_staff_id is null);
  elsif v_prev = 'packed' and p_next_status = 'shipped' then
    v_allowed := (v_can_assign) or (v_can_dispatch and (v_order.assigned_staff_id = v_uid or v_has_assigned_shipment or v_order.assigned_staff_id is null));
  else
    v_allowed := false;
  end if;

  if not v_allowed then
    raise exception 'Forbidden or invalid staff transition (% -> %). Cancellations, confirmations, and refunds require Admin privileges.', v_prev, p_next_status;
  end if;

  v_next_fulfilment := case p_next_status
    when 'packed' then 'packed'::public.fulfilment_status
    when 'shipped' then 'in_transit'::public.fulfilment_status
    else v_order.fulfilment_status
  end;

  update public.orders
     set order_status = p_next_status,
         fulfilment_status = v_next_fulfilment,
         admin_notes = case when v_can_assign and coalesce(trim(p_note), '') <> '' then trim(p_note) else admin_notes end
   where id = p_order_id
   returning * into v_order;

  insert into public.order_events (order_id, from_status, to_status, note, actor_user_id)
  values (p_order_id, v_prev, p_next_status, coalesce(trim(p_note), ''), v_uid);

  select coalesce(email, 'staff') into v_actor_email
    from public.admin_profiles where user_id = v_uid;

  insert into public.audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, summary)
  values (
    v_uid,
    coalesce(v_actor_email, 'staff'),
    'staff.order_transition',
    'order',
    p_order_id::text,
    format('Staff moved order %s %s -> %s', v_order.order_number, v_prev, p_next_status)
  );

  return jsonb_build_object(
    'id', v_order.id,
    'orderNumber', v_order.order_number,
    'orderStatus', v_order.order_status::text,
    'fulfilmentStatus', v_order.fulfilment_status::text
  );
end;
$$;

revoke all on function public.staff_transition_order(uuid, public.order_status, text) from public;
grant execute on function public.staff_transition_order(uuid, public.order_status, text) to authenticated;

create or replace function public.staff_list_shipments()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_can_all boolean := public.has_admin_permission('orders.assign') or public.has_admin_permission('shipping.manage') or public.has_admin_permission('orders.view');
  v_can_dispatch boolean := public.has_admin_permission('shipments.dispatch');
  v_can_customers boolean := public.has_admin_permission('customers.view');
begin
  if not (
    public.has_admin_permission('shipments.view')
    or public.has_admin_permission('shipments.dispatch')
    or public.has_admin_permission('shipping.manage')
    or public.has_admin_permission('orders.view')
  ) then
    raise exception 'Forbidden: shipments.view permission required';
  end if;

  return coalesce((
    select jsonb_agg(row_json order by created_at_ts desc)
    from (
      select
        o.created_at as created_at_ts,
        jsonb_build_object(
          'shipmentId', s.id,
          'orderId', o.id,
          'orderNumber', o.order_number,
          'orderStatus', o.order_status::text,
          'shipmentStatus', coalesce(s.status::text, 'pending'),
          'carrierName', coalesce(s.carrier_name, ''),
          'trackingNumber', coalesce(s.tracking_number, ''),
          'trackingUrl', coalesce(s.tracking_url, ''),
          'assignedStaffId', coalesce(s.assigned_staff_id, o.assigned_staff_id),
          'assignedStaffName', assignee.display_name,
          'dispatchedAt', s.dispatched_at,
          'deliveredAt', s.delivered_at,
          'notes', coalesce(s.notes, ''),
          'shippingCity', coalesce(ship_addr.city, ''),
          'shippingState', coalesce(ship_addr.state, ''),
          'shippingPostalCode', coalesce(ship_addr.postal_code, ''),
          'addressRevealed', (
            v_can_customers
            or ((coalesce(s.assigned_staff_id, o.assigned_staff_id) = v_uid) and v_can_dispatch)
          ),
          'shippingAddressRevealed',
            case
              when v_can_customers or ((coalesce(s.assigned_staff_id, o.assigned_staff_id) = v_uid) and v_can_dispatch)
                then jsonb_build_object(
                  'recipientName', coalesce(ship_addr.recipient_name, o.customer_name_snapshot),
                  'phone', coalesce(ship_addr.phone, ''),
                  'line1', coalesce(ship_addr.line1, ''),
                  'line2', coalesce(ship_addr.line2, ''),
                  'city', coalesce(ship_addr.city, ''),
                  'state', coalesce(ship_addr.state, ''),
                  'postalCode', coalesce(ship_addr.postal_code, '')
                )
              else null
            end,
          'updatedAt', coalesce(s.updated_at, o.updated_at)
        ) as row_json
      from public.orders o
      left join lateral (
        select sh.*
        from public.shipments sh
        where sh.order_id = o.id
        order by sh.created_at desc
        limit 1
      ) s on true
      left join public.admin_profiles assignee on assignee.user_id = coalesce(s.assigned_staff_id, o.assigned_staff_id)
      left join public.order_address_snapshots ship_addr
        on ship_addr.order_id = o.id and ship_addr.address_type = 'shipping'
      where
        (o.order_status in ('packed', 'shipped', 'delivered') or s.id is not null)
        and (
          v_can_all
          or not v_can_dispatch
          or coalesce(s.assigned_staff_id, o.assigned_staff_id) = v_uid
          or coalesce(s.assigned_staff_id, o.assigned_staff_id) is null
        )
      order by o.created_at desc
      limit 100
    ) q
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.staff_list_shipments() from public;
grant execute on function public.staff_list_shipments() to authenticated;

create or replace function public.staff_update_shipment(
  p_order_id uuid,
  p_status public.shipment_status,
  p_carrier_name text default '',
  p_tracking_number text default '',
  p_tracking_url text default '',
  p_location text default '',
  p_notes text default '',
  p_assigned_staff_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_order public.orders;
  v_shipment public.shipments;
  v_can_manage boolean := public.has_admin_permission('shipping.manage') or public.has_admin_permission('orders.manage') or public.has_admin_permission('orders.assign');
  v_can_dispatch boolean := public.has_admin_permission('shipments.dispatch');
  v_actor_email text;
  v_target_assignee uuid;
begin
  if not (v_can_manage or v_can_dispatch) then
    raise exception 'Forbidden: shipments.dispatch permission required';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order % not found', p_order_id;
  end if;

  select * into v_shipment from public.shipments where order_id = p_order_id order by created_at desc limit 1 for update;

  if not v_can_manage then
    if coalesce(v_shipment.assigned_staff_id, v_order.assigned_staff_id) is not null
       and coalesce(v_shipment.assigned_staff_id, v_order.assigned_staff_id) <> v_uid then
      raise exception 'Forbidden: shipment is assigned to another staff member';
    end if;
    if p_status in ('returned') then
      raise exception 'Forbidden: return shipment resolution requires Admin privileges';
    end if;
  end if;

  v_target_assignee := case
    when v_can_manage and p_assigned_staff_id is not null then p_assigned_staff_id
    else coalesce(v_shipment.assigned_staff_id, v_order.assigned_staff_id, v_uid)
  end;

  if v_shipment.id is null then
    insert into public.shipments (
      order_id, carrier_name, tracking_number, tracking_url, status,
      dispatched_at, delivered_at, notes, assigned_staff_id
    )
    values (
      p_order_id,
      trim(coalesce(p_carrier_name, '')),
      trim(coalesce(p_tracking_number, '')),
      trim(coalesce(p_tracking_url, '')),
      p_status,
      case when p_status in ('dispatched', 'in_transit', 'delivered') then timezone('utc', now()) else null end,
      case when p_status = 'delivered' then timezone('utc', now()) else null end,
      trim(coalesce(p_notes, '')),
      v_target_assignee
    )
    returning * into v_shipment;
  else
    update public.shipments
       set carrier_name = case when trim(coalesce(p_carrier_name, '')) <> '' then trim(p_carrier_name) else carrier_name end,
           tracking_number = case when trim(coalesce(p_tracking_number, '')) <> '' then trim(p_tracking_number) else tracking_number end,
           tracking_url = case when trim(coalesce(p_tracking_url, '')) <> '' then trim(p_tracking_url) else tracking_url end,
           status = p_status,
           dispatched_at = case when p_status in ('dispatched', 'in_transit') and dispatched_at is null then timezone('utc', now()) else dispatched_at end,
           delivered_at = case when p_status = 'delivered' and delivered_at is null then timezone('utc', now()) else delivered_at end,
           notes = case when trim(coalesce(p_notes, '')) <> '' then trim(p_notes) else notes end,
           assigned_staff_id = v_target_assignee
     where id = v_shipment.id
     returning * into v_shipment;
  end if;

  insert into public.shipment_events (shipment_id, status, location, description, actor_user_id)
  values (
    v_shipment.id,
    p_status,
    trim(coalesce(p_location, '')),
    coalesce(nullif(trim(coalesce(p_notes, '')), ''), format('Shipment status updated to %s', p_status::text)),
    v_uid
  );

  if p_status in ('dispatched', 'in_transit') and v_order.order_status = 'packed' then
    update public.orders
       set order_status = 'shipped',
           fulfilment_status = 'in_transit'
     where id = p_order_id;
    insert into public.order_events (order_id, from_status, to_status, note, actor_user_id)
    values (p_order_id, 'packed', 'shipped', format('Dispatched via %s (%s)', v_shipment.carrier_name, v_shipment.tracking_number), v_uid);
  end if;

  select coalesce(email, 'staff') into v_actor_email
    from public.admin_profiles where user_id = v_uid;

  insert into public.audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, summary)
  values (
    v_uid,
    coalesce(v_actor_email, 'staff'),
    'shipment.dispatch_update',
    'shipment',
    v_shipment.id::text,
    format('Updated shipment for %s to %s', v_order.order_number, p_status::text)
  );

  return jsonb_build_object(
    'shipmentId', v_shipment.id,
    'orderId', p_order_id,
    'status', v_shipment.status::text,
    'trackingNumber', v_shipment.tracking_number
  );
end;
$$;

revoke all on function public.staff_update_shipment(uuid, public.shipment_status, text, text, text, text, text, uuid) from public;
grant execute on function public.staff_update_shipment(uuid, public.shipment_status, text, text, text, text, text, uuid) to authenticated;

create or replace function public.staff_list_support_enquiries()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_can_all boolean := public.has_admin_permission('support.manage') or public.has_admin_permission('support.assign');
  v_can_full_pii boolean := public.has_admin_permission('support.manage') or public.has_admin_permission('customers.view');
begin
  if not (public.has_admin_permission('support.view_assigned') or public.has_admin_permission('support.manage')) then
    raise exception 'Forbidden: support permission required';
  end if;

  return coalesce((
    select jsonb_agg(row_json order by created_at_ts desc)
    from (
      select
        se.created_at as created_at_ts,
        jsonb_build_object(
          'id', se.id,
          'orderId', se.order_id,
          'orderNumber', o.order_number,
          'orderStatus', o.order_status::text,
          'fulfilmentStatus', o.fulfilment_status::text,
          'shipmentStatus', s.status::text,
          'trackingNumber', coalesce(s.tracking_number, ''),
          'subject', se.subject,
          'message', se.message,
          'status', se.status::text,
          'internalNote', se.internal_note,
          'assignedTo', se.assigned_to,
          'assignedStaffName', assignee.display_name,
          'piiRevealed', (v_can_full_pii or se.assigned_to = v_uid),
          'customerName', case when v_can_full_pii or se.assigned_to = v_uid then se.customer_name else left(se.customer_name, 1) || '***' end,
          'customerEmail', case when v_can_full_pii or se.assigned_to = v_uid then se.customer_email else public.mask_email_for_staff(se.customer_email) end,
          'customerPhone', case when v_can_full_pii or se.assigned_to = v_uid then se.customer_phone else public.mask_phone_for_staff(se.customer_phone) end,
          'createdAt', se.created_at,
          'updatedAt', se.updated_at
        ) as row_json
      from public.support_enquiries se
      left join public.admin_profiles assignee on assignee.user_id = se.assigned_to
      left join public.orders o on o.id = se.order_id
      left join lateral (
        select sh.status, sh.tracking_number
        from public.shipments sh
        where sh.order_id = o.id
        order by sh.created_at desc
        limit 1
      ) s on true
      where
        v_can_all
        or se.assigned_to = v_uid
        or (se.assigned_to is null and se.status = 'open'::public.support_status)
      order by se.created_at desc
      limit 100
    ) q
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.staff_list_support_enquiries() from public;
grant execute on function public.staff_list_support_enquiries() to authenticated;

create or replace function public.staff_assign_support_enquiry(
  p_enquiry_id uuid,
  p_staff_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_actor_email text;
  v_subject text;
  v_staff_name text;
begin
  if not (public.has_admin_permission('support.assign') or public.has_admin_permission('support.manage')) then
    raise exception 'Forbidden: support.assign permission required';
  end if;

  if p_staff_user_id is not null then
    select ap.display_name
      into v_staff_name
      from public.admin_profiles ap
      left join public.staff_profiles sp on sp.user_id = ap.user_id
     where ap.user_id = p_staff_user_id
       and ap.is_active = true
       and coalesce(sp.account_status, 'active'::public.staff_account_status) = 'active'::public.staff_account_status;
    if not found then
      raise exception 'Selected assignee is not an active staff member';
    end if;
  end if;

  update public.support_enquiries
     set assigned_to = p_staff_user_id
   where id = p_enquiry_id
   returning subject into v_subject;
  if not found then
    raise exception 'Support enquiry % not found', p_enquiry_id;
  end if;

  select coalesce(email, 'staff') into v_actor_email
    from public.admin_profiles where user_id = v_uid;

  insert into public.audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, summary)
  values (
    v_uid,
    coalesce(v_actor_email, 'staff'),
    'support.assign',
    'support_enquiry',
    p_enquiry_id::text,
    format('Assigned support enquiry "%s" to %s', left(v_subject, 60), coalesce(v_staff_name, 'Unassigned'))
  );

  if p_staff_user_id is not null and p_staff_user_id <> v_uid then
    insert into public.admin_notifications (
      title, message, severity, entity_type, entity_id, target_user_id
    )
    values (
      'Support enquiry assigned',
      format('Ticket "%s" has been assigned to you.', left(v_subject, 80)),
      'info',
      'support_enquiry',
      p_enquiry_id::text,
      p_staff_user_id
    );
  end if;
end;
$$;

revoke all on function public.staff_assign_support_enquiry(uuid, uuid) from public;
grant execute on function public.staff_assign_support_enquiry(uuid, uuid) to authenticated;

create or replace function public.staff_update_support_enquiry(
  p_enquiry_id uuid,
  p_status public.support_status,
  p_internal_note text default '',
  p_claim_if_unassigned boolean default false
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_enq public.support_enquiries;
  v_can_manage boolean := public.has_admin_permission('support.manage');
  v_can_assigned boolean := public.has_admin_permission('support.view_assigned');
  v_actor_email text;
begin
  if not (v_can_manage or v_can_assigned) then
    raise exception 'Forbidden: support permission required';
  end if;

  select * into v_enq from public.support_enquiries where id = p_enquiry_id for update;
  if not found then
    raise exception 'Support enquiry % not found', p_enquiry_id;
  end if;

  if not v_can_manage then
    if v_enq.assigned_to is not null and v_enq.assigned_to <> v_uid then
      raise exception 'Forbidden: enquiry is assigned to another staff member';
    end if;
    if v_enq.assigned_to is null and not p_claim_if_unassigned then
      raise exception 'Claim or be assigned this open enquiry before updating';
    end if;
  end if;

  update public.support_enquiries
     set status = p_status,
         internal_note = coalesce(p_internal_note, internal_note),
         assigned_to = case when assigned_to is null and p_claim_if_unassigned then v_uid else assigned_to end
   where id = p_enquiry_id;

  select coalesce(email, 'staff') into v_actor_email
    from public.admin_profiles where user_id = v_uid;

  insert into public.audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, summary)
  values (
    v_uid,
    coalesce(v_actor_email, 'staff'),
    'support.staff_update',
    'support_enquiry',
    p_enquiry_id::text,
    format('Updated support enquiry %s to %s', p_enquiry_id, p_status::text)
  );
end;
$$;

revoke all on function public.staff_update_support_enquiry(uuid, public.support_status, text, boolean) from public;
grant execute on function public.staff_update_support_enquiry(uuid, public.support_status, text, boolean) to authenticated;

create or replace function public.staff_create_task(
  p_title text,
  p_description text default '',
  p_priority public.staff_task_priority default 'normal',
  p_assigned_to uuid default null,
  p_entity_type text default '',
  p_entity_id text default '',
  p_due_at timestamptz default null
)
returns public.staff_tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_task public.staff_tasks;
  v_actor_email text;
begin
  if not (public.has_admin_permission('tasks.manage') or public.has_admin_permission('staff.manage')) then
    raise exception 'Forbidden: tasks.manage permission required';
  end if;

  if length(trim(coalesce(p_title, ''))) < 3 then
    raise exception 'Task title must be at least 3 characters';
  end if;

  insert into public.staff_tasks (
    title, description, priority, assigned_to, created_by, entity_type, entity_id, due_at
  )
  values (
    trim(p_title),
    trim(coalesce(p_description, '')),
    p_priority,
    coalesce(p_assigned_to, v_uid),
    v_uid,
    trim(coalesce(p_entity_type, '')),
    trim(coalesce(p_entity_id, '')),
    p_due_at
  )
  returning * into v_task;

  select coalesce(email, 'staff') into v_actor_email
    from public.admin_profiles where user_id = v_uid;

  insert into public.audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, summary)
  values (
    v_uid,
    coalesce(v_actor_email, 'staff'),
    'task.create',
    'staff_task',
    v_task.id::text,
    format('Created task "%s"', left(v_task.title, 80))
  );

  if v_task.assigned_to is not null and v_task.assigned_to <> v_uid then
    insert into public.admin_notifications (
      title, message, severity, entity_type, entity_id, target_user_id
    )
    values (
      'New task assigned',
      format('%s (Priority: %s)', left(v_task.title, 80), v_task.priority::text),
      case when v_task.priority = 'urgent' then 'warning'::public.notification_severity else 'info'::public.notification_severity end,
      'staff_task',
      v_task.id::text,
      v_task.assigned_to
    );
  end if;

  return v_task;
end;
$$;

revoke all on function public.staff_create_task(text, text, public.staff_task_priority, uuid, text, text, timestamptz) from public;
grant execute on function public.staff_create_task(text, text, public.staff_task_priority, uuid, text, text, timestamptz) to authenticated;

create or replace function public.staff_update_task(
  p_task_id uuid,
  p_status public.staff_task_status,
  p_completion_note text default ''
)
returns public.staff_tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_task public.staff_tasks;
  v_can_manage boolean := public.has_admin_permission('tasks.manage') or public.has_admin_permission('staff.manage');
  v_can_own boolean := public.has_admin_permission('tasks.view_own');
  v_actor_email text;
begin
  if not (v_can_manage or v_can_own) then
    raise exception 'Forbidden: task permission required';
  end if;

  select * into v_task from public.staff_tasks where id = p_task_id for update;
  if not found then
    raise exception 'Task % not found', p_task_id;
  end if;

  if not v_can_manage then
    if v_task.assigned_to <> v_uid then
      raise exception 'Forbidden: you can only update tasks assigned to you';
    end if;
    if p_status = 'cancelled' then
      raise exception 'Forbidden: cancelling tasks requires tasks.manage permission';
    end if;
  end if;

  update public.staff_tasks
     set status = p_status,
         completion_note = case when trim(coalesce(p_completion_note, '')) <> '' then trim(p_completion_note) else completion_note end,
         completed_at = case when p_status = 'completed' then timezone('utc', now()) else completed_at end
   where id = p_task_id
   returning * into v_task;

  select coalesce(email, 'staff') into v_actor_email
    from public.admin_profiles where user_id = v_uid;

  insert into public.audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, summary)
  values (
    v_uid,
    coalesce(v_actor_email, 'staff'),
    'task.update',
    'staff_task',
    v_task.id::text,
    format('Updated task "%s" -> %s', left(v_task.title, 70), p_status::text)
  );

  return v_task;
end;
$$;

revoke all on function public.staff_update_task(uuid, public.staff_task_status, text) from public;
grant execute on function public.staff_update_task(uuid, public.staff_task_status, text) to authenticated;

create or replace function public.staff_work_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_can_team boolean := public.has_admin_permission('reports.view_operational');
begin
  if not public.is_active_admin() then
    raise exception 'Forbidden: active staff/admin session required';
  end if;

  return jsonb_build_object(
    'scope', case when v_can_team then 'team_operational' else 'own_only' end,
    'own', jsonb_build_object(
      'openTasks', (select count(*) from public.staff_tasks where assigned_to = v_uid and status in ('pending', 'in_progress')),
      'completedTasks', (select count(*) from public.staff_tasks where assigned_to = v_uid and status = 'completed'),
      'assignedOrders', (select count(*) from public.orders where assigned_staff_id = v_uid and order_status in ('confirmed', 'packed')),
      'assignedShipments', (select count(*) from public.shipments where assigned_staff_id = v_uid and status in ('pending', 'label_created', 'dispatched')),
      'assignedEnquiries', (select count(*) from public.support_enquiries where assigned_to = v_uid and status in ('open', 'in_progress')),
      'actionsLast7Days', (select count(*) from public.audit_logs where actor_user_id = v_uid and created_at >= timezone('utc', now()) - interval '7 days')
    ),
    'teamOperational', case when v_can_team then jsonb_build_object(
      'confirmedOrders', (select count(*) from public.orders where order_status = 'confirmed'),
      'packedOrders', (select count(*) from public.orders where order_status = 'packed'),
      'pendingShipments', (select count(*) from public.shipments where status in ('pending', 'label_created')),
      'openEnquiries', (select count(*) from public.support_enquiries where status in ('open', 'in_progress')),
      'lowStockSkus', (select count(*) from public.inventory_stock where low_stock_threshold is not null and quantity_on_hand <= low_stock_threshold),
      'openTasks', (select count(*) from public.staff_tasks where status in ('pending', 'in_progress'))
    ) else null end
  );
end;
$$;

revoke all on function public.staff_work_summary() from public;
grant execute on function public.staff_work_summary() to authenticated;

-- ============================================================================
-- SECTION 6: RLS POLICIES & TIGHTENED SCOPING
-- ============================================================================
-- staff_profiles
drop policy if exists "Staff read own staff profile or managers read all" on public.staff_profiles;
create policy "Staff read own staff profile or managers read all" on public.staff_profiles
  for select to authenticated
  using (user_id = auth.uid() or public.has_admin_permission('staff.manage'));

drop policy if exists "Only staff managers manage staff profiles" on public.staff_profiles;
create policy "Only staff managers manage staff profiles" on public.staff_profiles
  for all to authenticated
  using (public.has_admin_permission('staff.manage'))
  with check (public.has_admin_permission('staff.manage'));

-- user_permission_overrides
drop policy if exists "Staff read own overrides or managers read all" on public.user_permission_overrides;
create policy "Staff read own overrides or managers read all" on public.user_permission_overrides
  for select to authenticated
  using (user_id = auth.uid() or public.has_admin_permission('staff.manage'));

drop policy if exists "Only staff managers manage permission overrides" on public.user_permission_overrides;
create policy "Only staff managers manage permission overrides" on public.user_permission_overrides
  for all to authenticated
  using (
    public.has_admin_permission('staff.manage')
    and permission_key not in ('staff.manage', 'tax.manage', 'settings.manage')
  )
  with check (
    public.has_admin_permission('staff.manage')
    and permission_key not in ('staff.manage', 'tax.manage', 'settings.manage')
  );

-- staff_tasks (non-managers mutate only via staff_update_task RPC to prevent column tampering)
drop policy if exists "Staff read own tasks or task managers read all" on public.staff_tasks;
create policy "Staff read own tasks or task managers read all" on public.staff_tasks
  for select to authenticated
  using (
    (public.has_admin_permission('tasks.view_own') and assigned_to = auth.uid())
    or public.has_admin_permission('tasks.manage')
    or public.has_admin_permission('staff.manage')
  );

drop policy if exists "Task managers manage staff tasks" on public.staff_tasks;
create policy "Task managers manage staff tasks" on public.staff_tasks
  for all to authenticated
  using (public.has_admin_permission('tasks.manage') or public.has_admin_permission('staff.manage'))
  with check (public.has_admin_permission('tasks.manage') or public.has_admin_permission('staff.manage'));

-- audit_logs: add own-only read policy for staff holding audit.view_own
drop policy if exists "Staff read own audit logs" on public.audit_logs;
create policy "Staff read own audit logs" on public.audit_logs
  for select to authenticated
  using (public.has_admin_permission('audit.view_own') and actor_user_id = auth.uid());

-- admin_notifications: enforce target_user_id & target_permission scoping
drop policy if exists "Active admins read notifications" on public.admin_notifications;
create policy "Active admins read notifications" on public.admin_notifications
  for select to authenticated
  using (
    public.is_active_admin()
    and (
      public.has_admin_permission('staff.manage')
      or (
        (target_user_id is null or target_user_id = auth.uid())
        and (target_permission = '' or public.has_admin_permission(target_permission))
      )
    )
  );

-- Tighten private admin bucket so operational staff cannot read/write exports or admin-private files
drop policy if exists "Active admins read/write private admin bucket" on storage.objects;
create policy "Active admins read/write private admin bucket" on storage.objects
  for all to authenticated
  using (
    bucket_id = 'admin-private'
    and (
      public.has_admin_permission('settings.manage')
      or public.has_admin_permission('tax.manage')
      or public.has_admin_permission('audit.view')
    )
  )
  with check (
    bucket_id = 'admin-private'
    and (
      public.has_admin_permission('settings.manage')
      or public.has_admin_permission('tax.manage')
      or public.has_admin_permission('audit.view')
    )
    and name not like '%..%'
  );

-- ============================================================================
-- SECTION 7: POST-RUN READ-ONLY VERIFICATION QUERIES
-- ============================================================================
-- 1) Confirm Phase 3 tables have RLS enabled:
-- select tablename, rowsecurity as rls_enabled
-- from pg_tables
-- where schemaname = 'public'
--   and tablename in ('staff_profiles', 'user_permission_overrides', 'staff_tasks')
-- order by tablename;
--
-- 2) Confirm 5 starter staff roles and permissions exist:
-- select r.key, count(rp.permission_key) as permission_count
-- from public.admin_roles r
-- left join public.admin_role_permissions rp on rp.role_id = r.id
-- group by r.key
-- order by r.key;
