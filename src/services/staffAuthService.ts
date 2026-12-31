import { supabase } from '@/lib/supabase';
import type { StaffSessionContext } from '@/types/staff';

interface RawStaffContext {
  authorized?: boolean;
  reason?: string;
  userId?: string;
  email?: string;
  displayName?: string;
  isActive?: boolean;
  accountStatus?: 'invited' | 'active' | 'suspended' | 'deactivated';
  department?: string;
  jobTitle?: string;
  phone?: string;
  employeeCode?: string;
  roles?: Array<{ key: string; name: string }>;
  permissions?: string[];
  overrides?: Array<{ permissionKey: string; effect: 'grant' | 'deny'; reason: string }>;
}

/**
 * Verifies the active Supabase Auth session against PostgreSQL via
 * `resolve_my_staff_context()` RPC. Never trusts client metadata or storage.
 */
export async function getStaffSession(): Promise<StaffSessionContext | null> {
  if (!supabase) {
    return null;
  }

  const { data: authRes, error: authErr } = await supabase.auth.getUser();
  if (authErr || !authRes.user) {
    return null;
  }

  const { data, error } = await supabase.rpc('resolve_my_staff_context');
  if (error) {
    // Migration pending guard: never fabricate permissions client-side
    const { data: adminCheck } = await supabase
      .from('admin_profiles')
      .select('user_id, email, display_name, is_active')
      .eq('user_id', authRes.user.id)
      .maybeSingle();

    if (!adminCheck) {
      return null;
    }

    return {
      authorized: false,
      reason: 'migration_pending',
      userId: adminCheck.user_id,
      email: adminCheck.email,
      displayName: adminCheck.display_name,
      isActive: false,
      accountStatus: adminCheck.is_active ? 'active' : 'deactivated',
      department: '',
      jobTitle: '',
      phone: '',
      employeeCode: '',
      roles: [],
      permissions: [],
      overrides: [],
    };
  }

  const ctx = (data ?? {}) as RawStaffContext;
  if (!ctx.authorized) {
    if (ctx.reason === 'status_blocked' && ctx.userId) {
      return {
        authorized: false,
        reason: 'status_blocked',
        userId: ctx.userId,
        email: ctx.email ?? authRes.user.email ?? '',
        displayName: ctx.displayName ?? 'Staff Account',
        isActive: Boolean(ctx.isActive),
        accountStatus: ctx.accountStatus ?? 'suspended',
        department: '',
        jobTitle: '',
        phone: '',
        employeeCode: '',
        roles: [],
        permissions: [],
        overrides: [],
      };
    }
    return null;
  }

  return {
    authorized: true,
    userId: ctx.userId ?? authRes.user.id,
    email: ctx.email ?? authRes.user.email ?? '',
    displayName: ctx.displayName ?? 'ANEXIA Staff',
    isActive: Boolean(ctx.isActive),
    accountStatus: ctx.accountStatus ?? 'active',
    department: ctx.department ?? '',
    jobTitle: ctx.jobTitle ?? '',
    phone: ctx.phone ?? '',
    employeeCode: ctx.employeeCode ?? '',
    roles: ctx.roles ?? [],
    permissions: ctx.permissions ?? [],
    overrides: ctx.overrides ?? [],
  };
}

export function hasStaffPermission(
  session: StaffSessionContext | null,
  permission: string,
): boolean {
  if (!session || !session.authorized || !session.isActive || session.accountStatus !== 'active') {
    return false;
  }
  if (session.roles.some((r) => r.key === 'owner_admin')) {
    return true;
  }
  return session.permissions.includes(permission);
}

export function hasAnyStaffPermission(
  session: StaffSessionContext | null,
  permissions: string[],
): boolean {
  return permissions.some((p) => hasStaffPermission(session, p));
}

export async function signInStaff(email: string, password: string): Promise<StaffSessionContext> {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.',
    );
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    throw new Error(error?.message || 'Staff sign-in failed');
  }

  const session = await getStaffSession();
  if (!session) {
    await supabase.auth.signOut();
    throw new Error(
      'Access denied: customer accounts and unauthorized users cannot sign in to the ANEXIA Staff Portal.',
    );
  }

  if (!session.authorized) {
    await supabase.auth.signOut();
    if (session.reason === 'migration_pending') {
      throw new Error(
        'Phase 3 SQL migration (202612040002_phase3_staff_system.sql) has not been executed in Supabase yet.',
      );
    }
    throw new Error(
      `Account access is currently ${session.accountStatus}. Contact the ANEXIA Owner Administrator.`,
    );
  }

  if (!hasAnyStaffPermission(session, ['staff.dashboard.view', 'dashboard.view'])) {
    await supabase.auth.signOut();
    throw new Error('Access denied: no active staff or admin portal permissions are assigned.');
  }

  return session;
}

export async function signOutStaff(): Promise<void> {
  if (supabase) {
    await supabase.auth.signOut();
  }
}
