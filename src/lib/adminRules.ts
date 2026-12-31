import type {
  CouponRecord,
  DashboardMetrics,
  InventoryStockRecord,
  OrderRecord,
  OrderStatus,
  ProductRecord,
} from '@/types/admin';

const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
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

export function getAllowedNextOrderStatuses(current: OrderStatus): OrderStatus[] {
  return ORDER_TRANSITIONS[current] ?? [];
}

export function canTransitionOrderStatus(from: OrderStatus, to: OrderStatus): boolean {
  return getAllowedNextOrderStatuses(from).includes(to);
}

/**
 * Computes real dashboard metrics from persisted database rows.
 * Documented formula:
 * - Gross Order Value = sum(total_amount) across non-cancelled, non-refunded orders.
 * - AOV = Gross Order Value / non-cancelled order count (0 when count is 0).
 * - Net Sales = sum(subtotal_amount - discount_amount) only when tax/refund rules are verified; null when tax_amount is 0/unconfigured across orders.
 */
export function computeDashboardMetrics(params: {
  orders: OrderRecord[];
  products: ProductRecord[];
  stocks: InventoryStockRecord[];
}): DashboardMetrics {
  const activeOrders = params.orders.filter(
    (o) => o.orderStatus !== 'cancelled' && o.orderStatus !== 'refunded',
  );
  const grossOrderValue = activeOrders.reduce((sum, o) => sum + o.totalAmount, 0);
  const aov =
    activeOrders.length > 0 ? Number((grossOrderValue / activeOrders.length).toFixed(2)) : 0;

  const hasVerifiedTaxData = activeOrders.some((o) => o.taxAmount > 0);
  const netSales =
    activeOrders.length === 0
      ? 0
      : hasVerifiedTaxData
        ? activeOrders.reduce((sum, o) => sum + Math.max(0, o.subtotalAmount - o.discountAmount), 0)
        : null;

  const outOfStockCount = params.stocks.filter((s) => s.quantityOnHand === 0).length;
  const lowStockCount = params.stocks.filter(
    (s) =>
      s.lowStockThreshold !== null &&
      s.quantityOnHand > 0 &&
      s.quantityOnHand <= s.lowStockThreshold,
  ).length;

  return {
    totalOrders: params.orders.length,
    grossOrderValue,
    netSales,
    aov,
    totalProducts: params.products.length,
    activeProducts: params.products.filter((p) => p.status === 'active').length,
    lowStockCount,
    outOfStockCount,
    pendingFulfilmentCount: params.orders.filter((o) =>
      ['pending_confirmation', 'confirmed', 'packed'].includes(o.orderStatus),
    ).length,
  };
}

/**
 * Local validation preview matching trusted Postgres validate_coupon_code RPC.
 */
export function evaluateCouponPreview(
  coupon: CouponRecord,
  subtotal: number,
  now: Date = new Date(),
): { valid: boolean; discountAmount: number; reason: string } {
  if (!coupon.isActive) return { valid: false, discountAmount: 0, reason: 'Coupon is inactive' };
  if (coupon.startsAt && now < new Date(coupon.startsAt)) {
    return { valid: false, discountAmount: 0, reason: 'Coupon is not active yet' };
  }
  if (coupon.endsAt && now > new Date(coupon.endsAt)) {
    return { valid: false, discountAmount: 0, reason: 'Coupon has expired' };
  }
  if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) {
    return { valid: false, discountAmount: 0, reason: 'Coupon usage limit reached' };
  }
  if (subtotal < coupon.minOrderAmount) {
    return { valid: false, discountAmount: 0, reason: 'Minimum order amount not met' };
  }

  let discount =
    coupon.discountType === 'percentage'
      ? Number(((subtotal * coupon.discountValue) / 100).toFixed(2))
      : coupon.discountValue;

  if (coupon.discountType === 'percentage' && coupon.maxDiscountAmount !== null) {
    discount = Math.min(discount, coupon.maxDiscountAmount);
  }
  discount = Math.min(discount, subtotal);
  return { valid: true, discountAmount: discount, reason: 'Coupon valid' };
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function formatMoney(amount: number, currency = 'INR'): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  return `${local.slice(0, 2)}${'*'.repeat(Math.max(2, local.length - 2))}@${domain}`;
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\s+/g, '');
  if (digits.length < 4) return '****';
  return `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = String(value ?? '');
  const formulaSafe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function buildCsvString(
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>,
): string {
  return [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\n');
}
