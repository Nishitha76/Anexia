import type { OrderStatus } from '@/types/admin';
import type { PermissionOverrideEffect } from '@/types/staff';

export const RESTRICTED_OVERRIDE_PERMISSIONS = [
  'staff.manage',
  'tax.manage',
  'settings.manage',
] as const;

export const STARTER_STAFF_ROLE_KEYS = [
  'operations_manager',
  'order_processor',
  'inventory_staff',
  'support_staff',
  'dispatch_staff',
] as const;

export function isRestrictedOverridePermission(permissionKey: string): boolean {
  return (RESTRICTED_OVERRIDE_PERMISSIONS as readonly string[]).includes(permissionKey);
}

/**
 * Computes effective permission keys using server-matched RBAC precedence:
 * 1. `owner_admin` holds all permissions.
 * 2. Explicit `deny` override always beats role grants.
 * 3. Explicit `grant` override is applied ONLY for non-restricted keys.
 */
export function computeEffectivePermissions(params: {
  roleKeys: string[];
  rolePermissions: string[];
  overrides: Array<{ permissionKey: string; effect: PermissionOverrideEffect }>;
  allPermissionKeys?: string[];
}): string[] {
  if (params.roleKeys.includes('owner_admin')) {
    return params.allPermissionKeys
      ? [...params.allPermissionKeys]
      : Array.from(new Set(params.rolePermissions));
  }

  const effective = new Set<string>(params.rolePermissions);

  for (const override of params.overrides) {
    if (override.effect === 'grant' && !isRestrictedOverridePermission(override.permissionKey)) {
      effective.add(override.permissionKey);
    }
  }

  for (const override of params.overrides) {
    if (override.effect === 'deny') {
      effective.delete(override.permissionKey);
    }
  }

  return Array.from(effective).sort();
}

/**
 * Mirrors `staff_transition_order` PostgreSQL RPC permissions.
 * Non-admin staff can never confirm, cancel, or refund orders.
 */
export function getAllowedStaffOrderTransitions(params: {
  currentStatus: OrderStatus;
  permissions: string[];
  roles?: string[];
  isAssignedToSelfOrUnassigned: boolean;
}): OrderStatus[] {
  const isOwner = params.roles?.includes('owner_admin') ?? false;
  if (isOwner || params.permissions.includes('orders.manage')) {
    const adminMap: Record<OrderStatus, OrderStatus[]> = {
      pending_confirmation: ['confirmed', 'cancelled', 'payment_failed'],
      payment_failed: ['pending_confirmation', 'confirmed', 'cancelled'],
      confirmed: ['packed', 'cancelled'],
      packed: ['shipped', 'cancelled'],
      shipped: ['delivered', 'refund_requested'],
      delivered: ['refund_requested'],
      cancelled: [],
      refund_requested: ['partially_refunded', 'refunded', 'delivered'],
      partially_refunded: ['refunded'],
      refunded: [],
    };
    return adminMap[params.currentStatus] ?? [];
  }

  const canFulfil = params.permissions.includes('orders.update_fulfilment');
  const canAssign = params.permissions.includes('orders.assign');
  const canDispatch = params.permissions.includes('shipments.dispatch');

  if (params.currentStatus === 'confirmed') {
    if (canFulfil && (canAssign || params.isAssignedToSelfOrUnassigned)) {
      return ['packed'];
    }
    return [];
  }

  if (params.currentStatus === 'packed') {
    if (canAssign || (canDispatch && params.isAssignedToSelfOrUnassigned)) {
      return ['shipped'];
    }
    return [];
  }

  return [];
}

export function maskEmailForDisplay(email: string): string {
  const clean = email.trim();
  const at = clean.indexOf('@');
  if (at <= 0) return clean ? '****' : '';
  const local = clean.slice(0, at);
  const domain = clean.slice(at + 1);
  return `${local.slice(0, Math.min(2, local.length))}****@${domain}`;
}

export function maskPhoneForDisplay(phone: string): string {
  const clean = phone.replace(/\s+/g, '');
  if (!clean) return '';
  if (clean.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}
