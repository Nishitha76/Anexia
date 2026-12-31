import type { InventoryMovementType, OrderStatus } from './admin';

export type ShipmentStatus =
  | 'pending'
  | 'label_created'
  | 'dispatched'
  | 'in_transit'
  | 'delivered'
  | 'failed_delivery'
  | 'returned';

export type StaffAccountStatus = 'invited' | 'active' | 'suspended' | 'deactivated';

export type StaffTaskStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';

export type StaffTaskPriority = 'low' | 'normal' | 'high' | 'urgent';

export type PermissionOverrideEffect = 'grant' | 'deny';

export interface StaffRoleRef {
  key: string;
  name: string;
}

export interface StaffPermissionOverride {
  permissionKey: string;
  effect: PermissionOverrideEffect;
  reason: string;
}

export interface StaffSessionContext {
  authorized: boolean;
  reason?: string;
  userId: string;
  email: string;
  displayName: string;
  isActive: boolean;
  accountStatus: StaffAccountStatus;
  department: string;
  jobTitle: string;
  phone: string;
  employeeCode: string;
  roles: StaffRoleRef[];
  permissions: string[];
  overrides: StaffPermissionOverride[];
}

export interface StaffAssignee {
  userId: string;
  displayName: string;
  department: string;
  jobTitle: string;
  roles: string[];
}

export interface StaffRevealedAddress {
  recipientName: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  postalCode: string;
}

export interface StaffOperationalOrderItem {
  id: string;
  productName: string;
  variantLabel: string;
  sku: string;
  quantity: number;
}

export interface StaffOperationalOrder {
  id: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  paymentStatus: string;
  fulfilmentStatus: string;
  assignedStaffId: string | null;
  assignedStaffName: string | null;
  customerNameDisplay: string;
  customerEmailMasked: string;
  customerPhoneDisplay: string;
  shippingCity: string;
  shippingState: string;
  shippingPostalCode: string;
  piiRevealed: boolean;
  shippingAddressRevealed: StaffRevealedAddress | null;
  internalNotes: string;
  totalAmount: number | null;
  itemCount: number;
  items: StaffOperationalOrderItem[];
  shipmentId: string | null;
  shipmentStatus: ShipmentStatus | null;
  carrierName: string;
  trackingNumber: string;
  createdAt: string;
  updatedAt: string;
}

export interface StaffShipmentRecord {
  shipmentId: string | null;
  orderId: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  shipmentStatus: ShipmentStatus;
  carrierName: string;
  trackingNumber: string;
  trackingUrl: string;
  assignedStaffId: string | null;
  assignedStaffName: string | null;
  dispatchedAt: string | null;
  deliveredAt: string | null;
  notes: string;
  shippingCity: string;
  shippingState: string;
  shippingPostalCode: string;
  addressRevealed: boolean;
  shippingAddressRevealed: StaffRevealedAddress | null;
  updatedAt: string;
}

export interface StaffSupportEnquiry {
  id: string;
  orderId: string | null;
  orderNumber: string | null;
  orderStatus: string | null;
  fulfilmentStatus: string | null;
  shipmentStatus: string | null;
  trackingNumber: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  internalNote: string;
  assignedTo: string | null;
  assignedStaffName: string | null;
  piiRevealed: boolean;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  createdAt: string;
  updatedAt: string;
}

export interface StaffTaskRecord {
  id: string;
  title: string;
  description: string;
  priority: StaffTaskPriority;
  status: StaffTaskStatus;
  assignedTo: string | null;
  assignedStaffName: string | null;
  createdBy: string | null;
  entityType: string;
  entityId: string;
  dueAt: string | null;
  completedAt: string | null;
  completionNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface StaffInventoryBalance {
  id: string;
  variantId: string;
  sku: string;
  variantLabel: string;
  productName: string;
  locationId: string;
  locationName: string;
  quantityOnHand: number;
  quantityReserved: number;
  lowStockThreshold: number | null;
}

export interface StaffInventoryMovement {
  id: string;
  sku: string;
  locationName: string;
  movementType: InventoryMovementType;
  quantityDelta: number;
  balanceBefore: number;
  balanceAfter: number;
  notes: string;
  createdAt: string;
}

export interface StaffWorkSummary {
  scope: 'own_only' | 'team_operational';
  own: {
    openTasks: number;
    completedTasks: number;
    assignedOrders: number;
    assignedShipments: number;
    assignedEnquiries: number;
    actionsLast7Days: number;
  };
  teamOperational: {
    confirmedOrders: number;
    packedOrders: number;
    pendingShipments: number;
    openEnquiries: number;
    lowStockSkus: number;
    openTasks: number;
  } | null;
}

export interface StaffAuditEntry {
  id: string;
  actorUserId: string | null;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}
