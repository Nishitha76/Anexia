import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeEffectivePermissions,
  getAllowedStaffOrderTransitions,
  isRestrictedOverridePermission,
} from '@/lib/staffRules';
import { hasAdminPanelAuthorization } from '@/services/adminAuthService';

const ROOT = path.resolve(__dirname, '../..');

describe('Phase 3 Staff SQL Migration, Edge Function & Security Rules', () => {
  it('enforces additive Phase 3 tables, RLS, deny-overrides-grant, masked PII, and transition boundaries', () => {
    const sqlPath = path.join(ROOT, 'supabase/migrations/202612040002_phase3_staff_system.sql');
    expect(fs.existsSync(sqlPath)).toBe(true);

    const sql = fs.readFileSync(sqlPath, 'utf8');
    expect(sql).not.toMatch(/\bdrop\s+table\b/i);
    expect(sql).not.toMatch(/\btruncate\b/i);
    expect(sql).not.toMatch(/\bdrop\s+[^;]*\bcascade;/i);

    for (const tbl of ['staff_profiles', 'user_permission_overrides', 'staff_tasks']) {
      expect(sql).toContain(`create table if not exists public.${tbl}`);
      expect(sql).toContain(`alter table public.${tbl} enable row level security`);
    }

    for (const roleKey of [
      'operations_manager',
      'order_processor',
      'inventory_staff',
      'support_staff',
      'dispatch_staff',
    ]) {
      expect(sql).toContain(`'${roleKey}'`);
    }

    expect(sql).toMatch(/if v_override = 'deny' then\s+return false/i);
    expect(sql).toContain(
      "permission_key not in ('staff.manage', 'tax.manage', 'settings.manage')",
    );
    expect(sql).toMatch(/admin-private/i);
    expect(sql).toMatch(
      /has_admin_permission\('audit\.view_own'\) and actor_user_id = auth\.uid\(\)/i,
    );
    expect(sql).toMatch(/mask_email_for_staff/i);
    expect(sql).toMatch(/staff_transition_order/i);
    expect(sql).toMatch(/resolve_my_staff_context/i);
  });

  it('verifies admin-invite-staff Edge Function checks caller JWT and staff.manage permission across all workflows', () => {
    const fnPath = path.join(ROOT, 'supabase/functions/admin-invite-staff/index.ts');
    expect(fs.existsSync(fnPath)).toBe(true);

    const code = fs.readFileSync(fnPath, 'utf8');
    expect(code).toContain("Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')");
    expect(code).toContain('has_admin_permission');
    expect(code).toContain("'staff.manage'");
    expect(code).toContain('auth.admin.createUser');
    expect(code).toContain('auth.admin.inviteUserByEmail');
    expect(code).toContain('resetPasswordForEmail');
    expect(code).toContain('auth.admin.signOut');
    expect(code).toContain(".neq('key', 'owner_admin')");
  });

  it('denies Admin Panel access to pure /staff-only roles unless explicitly authorized', () => {
    expect(
      hasAdminPanelAuthorization(
        ['inventory_staff'],
        ['staff.dashboard.view', 'inventory.view', 'inventory.adjust', 'tasks.view_own'],
      ),
    ).toBe(false);
    expect(
      hasAdminPanelAuthorization(
        ['operations_manager'],
        [
          'staff.dashboard.view',
          'orders.view_assigned',
          'orders.assign',
          'reports.view_operational',
        ],
      ),
    ).toBe(false);
    expect(
      hasAdminPanelAuthorization(['catalogue_manager'], ['dashboard.view', 'catalogue.manage']),
    ).toBe(true);
    expect(hasAdminPanelAuthorization(['owner_admin'], [])).toBe(true);
  });

  it('applies deny-overrides-grant precedence and blocks restricted override escalations', () => {
    expect(isRestrictedOverridePermission('staff.manage')).toBe(true);
    expect(isRestrictedOverridePermission('tax.manage')).toBe(true);
    expect(isRestrictedOverridePermission('settings.manage')).toBe(true);
    expect(isRestrictedOverridePermission('inventory.adjust')).toBe(false);

    const effective = computeEffectivePermissions({
      roleKeys: ['order_processor'],
      rolePermissions: [
        'staff.dashboard.view',
        'orders.view_assigned',
        'orders.update_fulfilment',
        'inventory.view',
      ],
      overrides: [
        { permissionKey: 'inventory.view', effect: 'deny' },
        { permissionKey: 'shipments.dispatch', effect: 'grant' },
        // Privilege escalation attempts must be ignored:
        { permissionKey: 'staff.manage', effect: 'grant' },
        { permissionKey: 'tax.manage', effect: 'grant' },
        { permissionKey: 'settings.manage', effect: 'grant' },
      ],
    });

    expect(effective).not.toContain('inventory.view');
    expect(effective).toContain('shipments.dispatch');
    expect(effective).not.toContain('staff.manage');
    expect(effective).not.toContain('tax.manage');
    expect(effective).not.toContain('settings.manage');
  });

  it('restricts staff order transitions by role permissions and never permits cancel/refund without orders.manage', () => {
    const processorPerms = [
      'staff.dashboard.view',
      'orders.view_assigned',
      'orders.update_fulfilment',
    ];
    expect(
      getAllowedStaffOrderTransitions({
        currentStatus: 'confirmed',
        permissions: processorPerms,
        isAssignedToSelfOrUnassigned: true,
      }),
    ).toEqual(['packed']);

    expect(
      getAllowedStaffOrderTransitions({
        currentStatus: 'packed',
        permissions: processorPerms,
        isAssignedToSelfOrUnassigned: true,
      }),
    ).toEqual([]);

    const dispatchPerms = ['staff.dashboard.view', 'orders.view_assigned', 'shipments.dispatch'];
    expect(
      getAllowedStaffOrderTransitions({
        currentStatus: 'packed',
        permissions: dispatchPerms,
        isAssignedToSelfOrUnassigned: true,
      }),
    ).toEqual(['shipped']);

    const opsManagerPerms = [
      'staff.dashboard.view',
      'orders.view_assigned',
      'orders.update_fulfilment',
      'orders.assign',
      'shipments.dispatch',
    ];
    expect(
      getAllowedStaffOrderTransitions({
        currentStatus: 'confirmed',
        permissions: opsManagerPerms,
        isAssignedToSelfOrUnassigned: true,
      }),
    ).toEqual(['packed']);
    expect(
      getAllowedStaffOrderTransitions({
        currentStatus: 'shipped',
        permissions: opsManagerPerms,
        isAssignedToSelfOrUnassigned: true,
      }),
    ).toEqual([]);
  });
});
