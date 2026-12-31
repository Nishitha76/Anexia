import { supabase } from '@/lib/supabase';
import type {
  AdminNotificationRecord,
  InventoryLocationRecord,
  InventoryMovementType,
  OrderStatus,
} from '@/types/admin';
import type {
  ShipmentStatus,
  StaffAssignee,
  StaffAuditEntry,
  StaffInventoryBalance,
  StaffInventoryMovement,
  StaffOperationalOrder,
  StaffSessionContext,
  StaffShipmentRecord,
  StaffSupportEnquiry,
  StaffTaskPriority,
  StaffTaskRecord,
  StaffTaskStatus,
  StaffWorkSummary,
} from '@/types/staff';

function requireSupabase() {
  if (!supabase) {
    throw new Error('Supabase client is not configured.');
  }
  return supabase;
}

export async function getStaffWorkSummary(): Promise<StaffWorkSummary> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('staff_work_summary');
  if (error) throw new Error(error.message);
  return data as StaffWorkSummary;
}

export async function listStaffAssignees(): Promise<StaffAssignee[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('staff_list_assignees');
  if (error) throw new Error(error.message);
  return (data ?? []) as StaffAssignee[];
}

export async function listStaffOperationalOrders(): Promise<StaffOperationalOrder[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('staff_list_operational_orders');
  if (error) throw new Error(error.message);
  return (data ?? []) as StaffOperationalOrder[];
}

export async function assignStaffOrder(orderId: string, staffUserId: string | null): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('staff_assign_order', {
    p_order_id: orderId,
    p_staff_user_id: staffUserId,
  });
  if (error) throw new Error(error.message);
}

export async function transitionStaffOrder(
  orderId: string,
  nextStatus: OrderStatus,
  note = '',
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('staff_transition_order', {
    p_order_id: orderId,
    p_next_status: nextStatus,
    p_note: note,
  });
  if (error) throw new Error(error.message);
}

export async function listStaffShipments(): Promise<StaffShipmentRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('staff_list_shipments');
  if (error) throw new Error(error.message);
  return (data ?? []) as StaffShipmentRecord[];
}

export async function updateStaffShipment(params: {
  orderId: string;
  status: ShipmentStatus;
  carrierName: string;
  trackingNumber: string;
  trackingUrl?: string;
  location?: string;
  notes?: string;
  assignedStaffId?: string | null;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('staff_update_shipment', {
    p_order_id: params.orderId,
    p_status: params.status,
    p_carrier_name: params.carrierName,
    p_tracking_number: params.trackingNumber,
    p_tracking_url: params.trackingUrl ?? '',
    p_location: params.location ?? '',
    p_notes: params.notes ?? '',
    p_assigned_staff_id: params.assignedStaffId ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function listStaffInventoryOverview(): Promise<{
  balances: StaffInventoryBalance[];
  locations: InventoryLocationRecord[];
  movements: StaffInventoryMovement[];
}> {
  const client = requireSupabase();
  const [stockRes, locRes, movRes] = await Promise.all([
    client
      .from('inventory_stock')
      .select(
        'id, variant_id, location_id, quantity_on_hand, quantity_reserved, low_stock_threshold, product_variants(sku, label, products(name)), inventory_locations(name)',
      )
      .order('quantity_on_hand', { ascending: true }),
    client
      .from('inventory_locations')
      .select('id, code, name, is_default, is_active')
      .eq('is_active', true),
    client
      .from('inventory_movements')
      .select(
        'id, movement_type, quantity_delta, balance_before, balance_after, notes, created_at, product_variants(sku), inventory_locations(name)',
      )
      .order('created_at', { ascending: false })
      .limit(50),
  ]);

  if (stockRes.error) throw new Error(stockRes.error.message);
  if (locRes.error) throw new Error(locRes.error.message);
  if (movRes.error) throw new Error(movRes.error.message);

  return {
    balances: (stockRes.data ?? []).map((row) => {
      const variant = row.product_variants as unknown as {
        sku?: string;
        label?: string;
        products?: { name?: string } | null;
      } | null;
      const loc = row.inventory_locations as unknown as { name?: string } | null;
      return {
        id: row.id,
        variantId: row.variant_id,
        sku: variant?.sku ?? '',
        variantLabel: variant?.label ?? '',
        productName: variant?.products?.name ?? '',
        locationId: row.location_id,
        locationName: loc?.name ?? 'Main Warehouse',
        quantityOnHand: row.quantity_on_hand,
        quantityReserved: row.quantity_reserved,
        lowStockThreshold: row.low_stock_threshold,
      };
    }),
    locations: (locRes.data ?? []).map((l) => ({
      id: l.id,
      code: l.code,
      name: l.name,
      isDefault: l.is_default,
      isActive: l.is_active,
    })),
    movements: (movRes.data ?? []).map((m) => {
      const variant = m.product_variants as unknown as { sku?: string } | null;
      const loc = m.inventory_locations as unknown as { name?: string } | null;
      return {
        id: m.id,
        sku: variant?.sku ?? '',
        locationName: loc?.name ?? '',
        movementType: m.movement_type as InventoryMovementType,
        quantityDelta: m.quantity_delta,
        balanceBefore: m.balance_before,
        balanceAfter: m.balance_after,
        notes: m.notes,
        createdAt: m.created_at,
      };
    }),
  };
}

export async function adjustStaffInventoryStock(params: {
  variantId: string;
  locationId: string;
  quantityDelta: number;
  movementType: Extract<
    InventoryMovementType,
    'receipt' | 'adjustment' | 'damaged_writeoff' | 'return_restock'
  >;
  notes?: string;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('adjust_inventory_stock', {
    p_variant_id: params.variantId,
    p_location_id: params.locationId,
    p_quantity_delta: params.quantityDelta,
    p_movement_type: params.movementType,
    p_supplier_id: null,
    p_unit_cost: null,
    p_notes: params.notes ?? '',
  });
  if (error) throw new Error(error.message);
}

export async function listStaffSupportEnquiries(): Promise<StaffSupportEnquiry[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('staff_list_support_enquiries');
  if (error) throw new Error(error.message);
  return (data ?? []) as StaffSupportEnquiry[];
}

export async function assignStaffSupportEnquiry(
  enquiryId: string,
  staffUserId: string | null,
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('staff_assign_support_enquiry', {
    p_enquiry_id: enquiryId,
    p_staff_user_id: staffUserId,
  });
  if (error) throw new Error(error.message);
}

export async function updateStaffSupportEnquiry(params: {
  enquiryId: string;
  status: StaffSupportEnquiry['status'];
  internalNote: string;
  claimIfUnassigned?: boolean;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('staff_update_support_enquiry', {
    p_enquiry_id: params.enquiryId,
    p_status: params.status,
    p_internal_note: params.internalNote,
    p_claim_if_unassigned: Boolean(params.claimIfUnassigned),
  });
  if (error) throw new Error(error.message);
}

export async function listStaffTasks(): Promise<StaffTaskRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('staff_tasks')
    .select('*, assignee:admin_profiles!staff_tasks_assigned_to_fkey(display_name)')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => {
    const assignee = row.assignee as unknown as { display_name?: string } | null;
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      priority: row.priority as StaffTaskPriority,
      status: row.status as StaffTaskStatus,
      assignedTo: row.assigned_to,
      assignedStaffName: assignee?.display_name ?? null,
      createdBy: row.created_by,
      entityType: row.entity_type,
      entityId: row.entity_id,
      dueAt: row.due_at,
      completedAt: row.completed_at,
      completionNote: row.completion_note,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  });
}

export async function createStaffTask(params: {
  title: string;
  description?: string;
  priority?: StaffTaskPriority;
  assignedTo?: string | null;
  entityType?: string;
  entityId?: string;
  dueAt?: string | null;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('staff_create_task', {
    p_title: params.title,
    p_description: params.description ?? '',
    p_priority: params.priority ?? 'normal',
    p_assigned_to: params.assignedTo || null,
    p_entity_type: params.entityType ?? '',
    p_entity_id: params.entityId ?? '',
    p_due_at: params.dueAt || null,
  });
  if (error) throw new Error(error.message);
}

export async function updateStaffTask(params: {
  taskId: string;
  status: StaffTaskStatus;
  completionNote?: string;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('staff_update_task', {
    p_task_id: params.taskId,
    p_status: params.status,
    p_completion_note: params.completionNote ?? '',
  });
  if (error) throw new Error(error.message);
}

export async function listStaffNotifications(): Promise<AdminNotificationRecord[]> {
  const client = requireSupabase();
  const { data: userRes } = await client.auth.getUser();
  const [notifRes, readRes] = await Promise.all([
    client
      .from('admin_notifications')
      .select('id, title, message, severity, entity_type, entity_id, created_at')
      .order('created_at', { ascending: false })
      .limit(50),
    userRes.user
      ? client
          .from('admin_notification_reads')
          .select('notification_id')
          .eq('user_id', userRes.user.id)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (notifRes.error) throw new Error(notifRes.error.message);
  if (readRes.error) throw new Error(readRes.error.message);

  const readSet = new Set((readRes.data ?? []).map((r) => r.notification_id));
  return (notifRes.data ?? []).map((n) => ({
    id: n.id,
    title: n.title,
    message: n.message,
    severity: n.severity,
    entityType: n.entity_type,
    entityId: n.entity_id,
    isRead: readSet.has(n.id),
    createdAt: n.created_at,
  }));
}

export async function markStaffNotificationRead(notificationId: string): Promise<void> {
  const client = requireSupabase();
  const { data: userRes } = await client.auth.getUser();
  if (!userRes.user) return;
  const { error } = await client
    .from('admin_notification_reads')
    .upsert(
      { notification_id: notificationId, user_id: userRes.user.id },
      { onConflict: 'notification_id,user_id' },
    );
  if (error) throw new Error(error.message);
}

export async function listOwnStaffAuditLogs(userId: string): Promise<StaffAuditEntry[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('audit_logs')
    .select('id, actor_user_id, actor_email, action, entity_type, entity_id, summary, created_at')
    .eq('actor_user_id', userId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);

  return (data ?? []).map((a) => ({
    id: a.id,
    actorUserId: a.actor_user_id,
    actorEmail: a.actor_email,
    action: a.action,
    entityType: a.entity_type,
    entityId: a.entity_id,
    summary: a.summary,
    createdAt: a.created_at,
  }));
}

export async function updateOwnStaffProfile(params: {
  displayName: string;
  phone: string;
}): Promise<StaffSessionContext> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('staff_update_own_profile', {
    p_display_name: params.displayName,
    p_phone: params.phone,
  });
  if (error) throw new Error(error.message);
  return data as StaffSessionContext;
}
