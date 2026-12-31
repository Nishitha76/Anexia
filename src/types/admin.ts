export interface AdminRoleSummary {
  id: string;
  key: string;
  name: string;
  description: string;
  permissions: string[];
}

export interface AdminSessionUser {
  id: string;
  email: string;
  displayName: string;
  isActive: boolean;
  roles: string[];
  permissions: string[];
}

export type ProductStatus = 'draft' | 'active' | 'archived';

export interface BrandRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  logoStoragePath: string;
  isStoreBrand: boolean;
  isActive: boolean;
}

export interface CategoryRecord {
  id: string;
  parentId: string | null;
  slug: string;
  name: string;
  description: string;
  imageStoragePath: string;
  sortOrder: number;
  isActive: boolean;
}

export interface ProductImageRecord {
  id: string;
  productId: string;
  variantId: string | null;
  storageBucket: string;
  storagePath: string;
  altText: string;
  sortOrder: number;
  isPrimary: boolean;
}

export interface ProductVariantRecord {
  id: string;
  productId: string;
  sku: string;
  barcode: string | null;
  label: string;
  sizeOrVolume: string;
  shadeOrFinish: string;
  currency: string;
  basePrice: number;
  mrp: number | null;
  salePrice: number | null;
  saleStartsAt: string | null;
  saleEndsAt: string | null;
  weightGrams: number;
  isDefault: boolean;
  isActive: boolean;
}

export interface ProductRecord {
  id: string;
  brandId: string;
  brandName: string;
  categoryId: string;
  categoryName: string;
  taxProfileId: string | null;
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  status: ProductStatus;
  ingredientsFull: string;
  directionsForUse: string;
  intendedUse: string;
  skinTypeNotes: string;
  warnings: string;
  storageInstructions: string;
  isFeatured: boolean;
  variants: ProductVariantRecord[];
  images: ProductImageRecord[];
  createdAt: string;
}

export interface SupplierRecord {
  id: string;
  businessName: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
  taxIdentifier: string;
  notes: string;
  isActive: boolean;
}

export interface ProductSupplierLink {
  id: string;
  productId: string;
  productName: string;
  supplierId: string;
  supplierName: string;
  supplierSku: string;
  lastUnitCost: number | null;
  currency: string;
  isPrimary: boolean;
}

export interface InventoryLocationRecord {
  id: string;
  code: string;
  name: string;
  isDefault: boolean;
  isActive: boolean;
}

export interface InventoryStockRecord {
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

export type InventoryMovementType =
  | 'opening'
  | 'receipt'
  | 'sale_allocation'
  | 'cancellation_restock'
  | 'return_restock'
  | 'adjustment'
  | 'damaged_writeoff';

export interface InventoryMovementRecord {
  id: string;
  variantId: string;
  sku: string;
  productName: string;
  locationName: string;
  movementType: InventoryMovementType;
  quantityDelta: number;
  balanceBefore: number;
  balanceAfter: number;
  unitCostSnapshot: number | null;
  notes: string;
  createdAt: string;
}

export type OrderStatus =
  | 'pending_confirmation'
  | 'confirmed'
  | 'packed'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'refund_requested'
  | 'refunded'
  | 'payment_failed'
  | 'partially_refunded';

export type PaymentStatus =
  | 'not_integrated'
  | 'unverified'
  | 'pending'
  | 'paid_manual'
  | 'refunded_internal'
  | 'created'
  | 'authorized'
  | 'captured'
  | 'failed'
  | 'cancelled'
  | 'refund_pending'
  | 'partially_refunded'
  | 'refunded'
  | 'cod_pending'
  | 'cod_collected';

export type FulfilmentStatus = 'unfulfilled' | 'packed' | 'in_transit' | 'delivered' | 'returned';

export interface OrderItemSnapshot {
  id: string;
  productNameSnapshot: string;
  variantLabelSnapshot: string;
  skuSnapshot: string;
  quantity: number;
  unitPriceSnapshot: number;
  mrpSnapshot: number | null;
  discountAmount: number;
  taxAmount: number;
  lineTotal: number;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  customerId: string | null;
  customerNameSnapshot: string;
  customerEmailSnapshot: string;
  customerPhoneSnapshot: string;
  currency: string;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  fulfilmentStatus: FulfilmentStatus;
  subtotalAmount: number;
  discountAmount: number;
  shippingAmount: number;
  taxAmount: number;
  totalAmount: number;
  couponCodeSnapshot: string | null;
  invoiceNumber: string | null;
  paymentMethod?: string;
  gstSupplyType?: string;
  razorpayOrderId?: string | null;
  razorpayPaymentId?: string | null;
  paidAt?: string | null;
  totalPaise?: number;
  adminNotes: string;
  items: OrderItemSnapshot[];
  createdAt: string;
}

export interface CustomerProfileRecord {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  isGuestOnly: boolean;
  isArchived: boolean;
  createdAt: string;
}

export interface CouponRecord {
  id: string;
  code: string;
  title: string;
  description: string;
  discountType: 'fixed' | 'percentage';
  discountValue: number;
  currency: string;
  minOrderAmount: number;
  maxDiscountAmount: number | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  usedCount: number;
  firstOrderOnly: boolean;
  isStackable: boolean;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
}

export type ReturnStatus =
  'requested' | 'approved_internal' | 'rejected' | 'refund_pending_external' | 'closed_internal';

export interface ReturnRequestRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  reason: string;
  status: ReturnStatus;
  requestedRefundAmount: number;
  approvedRefundAmount: number | null;
  externalRefundStatus: string;
  razorpayRefundId?: string | null;
  refundedAt?: string | null;
  adminDecisionNote: string;
  createdAt: string;
}

export interface TaxProfileRecord {
  id: string;
  name: string;
  hsnSacCode: string;
  description: string;
  isActive: boolean;
}

export interface TaxComponentRecord {
  id: string;
  code: string;
  name: string;
  description: string;
  isActive: boolean;
}

export interface TaxRateRecord {
  id: string;
  taxProfileId: string;
  taxProfileName: string;
  taxComponentId: string;
  componentCode: string;
  ratePercent: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  isActive: boolean;
}

export interface InvoiceSettingsRecord {
  gstRegistrationStatus:
    'pending_verification' | 'unregistered' | 'registered_regular' | 'registered_composition';
  gstin: string;
  legalEntityName: string;
  registeredState: string;
  registeredAddress: string;
  taxPricingMode: 'exclusive' | 'inclusive';
  shippingTaxable: boolean;
  shippingGstRate: number;
  invoiceTrigger: 'payment_captured' | 'order_confirmed';
  invoicePrefix: string;
  nextSequenceNumber: number;
  footerNote: string;
}

export interface PaymentGatewaySettingsRecord {
  provider: 'razorpay';
  gatewayEnabled: boolean;
  gatewayMode: 'test' | 'live';
  liveModeApproved: boolean;
  razorpayTestKeyId: string;
  razorpayLiveKeyId: string;
  currency: string;
  captureMode: string;
  codEnabled: boolean;
  codMinOrderInr: number;
  codMaxOrderInr: number | null;
  codFeeInr: number;
  reservationTtlMinutes: number;
  webhookConfigured: boolean;
}

export interface PaymentTransactionRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  provider: string;
  mode: string;
  status: PaymentStatus;
  amountInr: number;
  amountPaise: number;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  razorpaySignatureVerified: boolean;
  methodDetail: string;
  failureDescription: string;
  capturedAt: string | null;
  createdAt: string;
}

export interface PaymentWebhookEventRecord {
  id: string;
  eventId: string;
  eventType: string;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  signatureVerified: boolean;
  processingStatus: string;
  processingNote: string;
  receivedAt: string;
}

export interface PaymentRefundRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  razorpayRefundId: string | null;
  razorpayPaymentId: string;
  mode: string;
  amountInr: number;
  status: string;
  reason: string;
  createdAt: string;
}

export interface ShippingPincodeRuleRecord {
  id: string;
  pincodePrefix: string;
  zoneId: string | null;
  zoneName: string;
  state: string;
  isServiceable: boolean;
  codAllowed: boolean;
  estimatedDaysMin: number | null;
  estimatedDaysMax: number | null;
  shippingOverrideInr: number | null;
  notes: string;
  isActive: boolean;
}

export interface ShippingZoneRecord {
  id: string;
  name: string;
  countryCode: string;
  states: string[];
  isActive: boolean;
}

export interface ShippingRuleRecord {
  id: string;
  zoneId: string;
  zoneName: string;
  name: string;
  currency: string;
  flatRate: number;
  freeShippingThreshold: number | null;
  handlingNote: string;
  isActive: boolean;
}

export interface ShipmentRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  carrierName: string;
  trackingNumber: string;
  trackingUrl: string;
  status: string;
  notes: string;
  updatedAt: string;
}

export interface HomepageBannerRecord {
  id: string;
  slot: 'announcement' | 'hero' | 'editorial_story' | 'ingredient_spotlight';
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaUrl: string;
  imageStoragePath: string;
  imageAlt: string;
  sortOrder: number;
  isActive: boolean;
}

export interface ContentPostRecord {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  bodyMarkdown: string;
  categoryLabel: string;
  authorName: string;
  status: 'draft' | 'published' | 'archived';
  publishedAt: string | null;
  updatedAt: string;
}

export interface ProductReviewRecord {
  id: string;
  productId: string;
  productName: string;
  authorName: string;
  rating: number;
  title: string;
  body: string;
  isVerifiedPurchase: boolean;
  moderationStatus: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export interface SupportEnquiryRecord {
  id: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  internalNote: string;
  createdAt: string;
}

export interface StoreSettingsRecord {
  storeName: string;
  legalBusinessName: string;
  businessAddressText?: string;
  supportEmail: string;
  supportPhone: string;
  defaultCurrency: string;
  locale: string;
  timezone: string;
  seoDefaultTitle: string;
  seoDefaultDescription: string;
  setupStatusNote: string;
}

export interface AdminNotificationRecord {
  id: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  entityType: string;
  entityId: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface AdminProfileWithRoles {
  userId: string;
  email: string;
  displayName: string;
  isActive: boolean;
  accountStatus?: 'invited' | 'active' | 'suspended' | 'deactivated';
  department?: string;
  jobTitle?: string;
  phone?: string;
  employeeCode?: string;
  statusReason?: string;
  roleIds: string[];
  roleKeys?: string[];
  roleNames: string[];
  overrides?: Array<{
    permissionKey: string;
    effect: 'grant' | 'deny';
    reason: string;
  }>;
  createdAt: string;
}

export interface AdminPermissionCatalogItem {
  key: string;
  module: string;
  description: string;
}

export interface DashboardMetrics {
  totalOrders: number;
  grossOrderValue: number;
  netSales: number | null;
  aov: number;
  totalProducts: number;
  activeProducts: number;
  lowStockCount: number;
  outOfStockCount: number;
  pendingFulfilmentCount: number;
}
