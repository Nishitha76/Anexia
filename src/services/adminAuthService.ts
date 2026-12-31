import { supabase } from '@/lib/supabase';
import { computeEffectivePermissions } from '@/lib/staffRules';
import type { AdminSessionUser } from '@/types/admin';

const ADMIN_PANEL_AUTHORIZING_PERMISSIONS = [
  'dashboard.view',
  'staff.manage',
  'catalogue.manage',
  'tax.manage',
  'settings.manage',
  'promotions.manage',
  'customers.manage',
  'content.manage',
  'reviews.moderate',
  'orders.manage',
  'shipping.manage',
  'returns.manage',
  'audit.view',
];

export function hasAdminPanelAuthorization(
  roles: string[],
  effectivePermissions: string[],
): boolean {
  if (roles.includes('owner_admin')) return true;
  return ADMIN_PANEL_AUTHORIZING_PERMISSIONS.some((p) => effectivePermissions.includes(p));
}

/**
 * Verifies the active Supabase Auth session against database-backed
 * admin_profiles, staff_profiles, admin_user_roles, admin_role_permissions,
 * and user_permission_overrides. Enforces explicit Admin Panel authorization so
 * operational `/staff`-only roles cannot access Admin Panel routes unless authorized.
 */
export async function getAdminSession(): Promise<AdminSessionUser | null> {
  if (!supabase) {
    return null;
  }

  const { data: authRes, error: authErr } = await supabase.auth.getUser();
  if (authErr || !authRes.user) {
    return null;
  }

  const { data: profile, error: profileErr } = await supabase
    .from('admin_profiles')
    .select('user_id, email, display_name, is_active')
    .eq('user_id', authRes.user.id)
    .eq('is_active', true)
    .maybeSingle();

  if (profileErr || !profile) {
    return null;
  }

  const [roleRes, staffRes, overrideRes] = await Promise.all([
    supabase
      .from('admin_user_roles')
      .select('admin_roles(key, admin_role_permissions(permission_key))')
      .eq('user_id', authRes.user.id),
    supabase
      .from('staff_profiles')
      .select('account_status')
      .eq('user_id', authRes.user.id)
      .maybeSingle(),
    supabase
      .from('user_permission_overrides')
      .select('permission_key, effect')
      .eq('user_id', authRes.user.id),
  ]);

  if (roleRes.error) {
    return null;
  }

  // If Phase 3 staff_profiles exists and account is invited/suspended/deactivated, block access
  if (!staffRes.error && staffRes.data && staffRes.data.account_status !== 'active') {
    return null;
  }

  const roles: string[] = [];
  const rolePermissionsSet = new Set<string>();

  for (const row of roleRes.data ?? []) {
    const roleObj = row.admin_roles as unknown as {
      key: string;
      admin_role_permissions: Array<{ permission_key: string }>;
    } | null;
    if (roleObj) {
      roles.push(roleObj.key);
      for (const perm of roleObj.admin_role_permissions ?? []) {
        rolePermissionsSet.add(perm.permission_key);
      }
    }
  }

  const overrides = (!overrideRes.error ? (overrideRes.data ?? []) : []).map((o) => ({
    permissionKey: o.permission_key as string,
    effect: o.effect as 'grant' | 'deny',
  }));

  const effectivePermissions = computeEffectivePermissions({
    roleKeys: roles,
    rolePermissions: Array.from(rolePermissionsSet),
    overrides,
  });

  if (!hasAdminPanelAuthorization(roles, effectivePermissions)) {
    return null;
  }

  return {
    id: profile.user_id,
    email: profile.email,
    displayName: profile.display_name,
    isActive: profile.is_active,
    roles,
    permissions: effectivePermissions,
  };
}

export function hasPermission(user: AdminSessionUser | null, permission: string): boolean {
  if (!user || !user.isActive) return false;
  if (user.roles.includes('owner_admin')) return true;
  return user.permissions.includes(permission);
}

/**
 * Authenticates via Supabase Auth and verifies database Admin Panel authorization.
 */
export async function signInAdmin(email: string, password: string): Promise<AdminSessionUser> {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env and execute database_setup.sql in Supabase SQL Editor.',
    );
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    throw new Error(error?.message || 'Sign-in failed');
  }

  const verified = await getAdminSession();
  if (!verified) {
    await supabase.auth.signOut();
    throw new Error(
      'Access denied: this account is either inactive or authorized only for the Staff Portal (/staff), not the Admin Panel.',
    );
  }

  return verified;
}

export async function signOutAdmin(): Promise<void> {
  if (supabase) {
    await supabase.auth.signOut();
  }
}
