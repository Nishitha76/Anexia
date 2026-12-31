import { describe, expect, it } from 'vitest';
import {
  buildCsvString,
  canTransitionOrderStatus,
  computeDashboardMetrics,
  evaluateCouponPreview,
  formatMoney,
  getAllowedNextOrderStatuses,
  maskEmail,
  maskPhone,
  slugify,
} from '@/lib/adminRules';
import { couponSchema, productSchema, productVariantSchema } from '@/lib/adminValidators';
import type { CouponRecord, InventoryStockRecord, OrderRecord, ProductRecord } from '@/types/admin';

describe('Admin Business Rules, Pricing & Privacy Helpers', () => {
  it('enforces valid order state transitions and rejects invalid jumps', () => {
    expect(canTransitionOrderStatus('pending_confirmation', 'confirmed')).toBe(true);
    expect(canTransitionOrderStatus('confirmed', 'packed')).toBe(true);
    expect(canTransitionOrderStatus('delivered', 'packed')).toBe(false);
    expect(getAllowedNextOrderStatuses('cancelled')).toEqual([]);
  });

  it('evaluates percentage and fixed coupons with caps and minimum orders', () => {
    const coupon: CouponRecord = {
      id: 'c1',
      code: 'GLOW15',
      title: '15% Off',
      description: 'Up to INR 300',
      discountType: 'percentage',
      discountValue: 15,
      currency: 'INR',
      minOrderAmount: 1000,
      maxDiscountAmount: 300,
      usageLimit: 10,
      perCustomerLimit: 1,
      usedCount: 2,
      firstOrderOnly: false,
      isStackable: false,
      startsAt: null,
      endsAt: null,
      isActive: true,
    };

    expect(evaluateCouponPreview(coupon, 900).valid).toBe(false);
    expect(evaluateCouponPreview(coupon, 1500)).toEqual({
      valid: true,
      discountAmount: 225,
      reason: 'Coupon valid',
    });
    expect(evaluateCouponPreview(coupon, 3000).discountAmount).toBe(300);
    expect(evaluateCouponPreview({ ...coupon, usedCount: 10 }, 2000).valid).toBe(false);
  });

  it('computes documented real dashboard metrics and leaves netSales null without verified tax rows', () => {
    const orders: OrderRecord[] = [
      {
        id: 'o1',
        orderNumber: 'ALR-1001',
        customerId: null,
        customerNameSnapshot: 'Test Customer',
        customerEmailSnapshot: 'c@example.invalid',
        customerPhoneSnapshot: '',
        currency: 'INR',
        orderStatus: 'confirmed',
        paymentStatus: 'not_integrated',
        fulfilmentStatus: 'unfulfilled',
        subtotalAmount: 1499,
        discountAmount: 0,
        shippingAmount: 0,
        taxAmount: 0,
        totalAmount: 1499,
        couponCodeSnapshot: null,
        invoiceNumber: null,
        adminNotes: '',
        items: [],
        createdAt: '2026-12-03T00:00:00Z',
      },
      {
        id: 'o2',
        orderNumber: 'ALR-1002',
        customerId: null,
        customerNameSnapshot: 'Cancelled Customer',
        customerEmailSnapshot: 'c2@example.invalid',
        customerPhoneSnapshot: '',
        currency: 'INR',
        orderStatus: 'cancelled',
        paymentStatus: 'not_integrated',
        fulfilmentStatus: 'unfulfilled',
        subtotalAmount: 2000,
        discountAmount: 0,
        shippingAmount: 0,
        taxAmount: 0,
        totalAmount: 2000,
        couponCodeSnapshot: null,
        invoiceNumber: null,
        adminNotes: '',
        items: [],
        createdAt: '2026-12-03T00:00:00Z',
      },
    ];
    const products: ProductRecord[] = [
      {
        id: 'p1',
        brandId: 'b1',
        brandName: 'ANEXIA',
        categoryId: 'cat1',
        categoryName: 'Face Care',
        taxProfileId: null,
        slug: 'serum',
        name: 'Serum',
        shortDescription: 'Hydrating serum',
        description: 'Hydrating daily serum',
        status: 'active',
        ingredientsFull: '',
        directionsForUse: '',
        intendedUse: '',
        skinTypeNotes: '',
        warnings: '',
        storageInstructions: '',
        isFeatured: true,
        variants: [],
        images: [],
        createdAt: '2026-12-03T00:00:00Z',
      },
    ];
    const stocks: InventoryStockRecord[] = [
      {
        id: 's1',
        variantId: 'v1',
        sku: 'ALR-01',
        variantLabel: '30 ml',
        productName: 'Serum',
        locationId: 'loc1',
        locationName: 'Main Warehouse',
        quantityOnHand: 3,
        quantityReserved: 0,
        lowStockThreshold: 5,
      },
      {
        id: 's2',
        variantId: 'v2',
        sku: 'ALR-02',
        variantLabel: '50 ml',
        productName: 'Cream',
        locationId: 'loc1',
        locationName: 'Main Warehouse',
        quantityOnHand: 0,
        quantityReserved: 0,
        lowStockThreshold: 5,
      },
    ];

    const metrics = computeDashboardMetrics({ orders, products, stocks });
    expect(metrics.totalOrders).toBe(2);
    expect(metrics.grossOrderValue).toBe(1499);
    expect(metrics.aov).toBe(1499);
    expect(metrics.netSales).toBeNull();
    expect(metrics.activeProducts).toBe(1);
    expect(metrics.lowStockCount).toBe(1);
    expect(metrics.outOfStockCount).toBe(1);
    expect(metrics.pendingFulfilmentCount).toBe(1);
  });

  it('masks email and phone PII, formats INR, and neutralizes CSV injection', () => {
    expect(maskEmail('ananya@anexia.in')).toBe('an****@anexia.in');
    expect(maskPhone('9876543210')).toBe('******3210');
    expect(formatMoney(1499, 'INR')).toContain('1,499');

    const csv = buildCsvString(['Name', 'Note'], [['=CMD()', 'Hello, "world"']]);
    expect(csv).toContain("'=CMD()");
    expect(csv).toContain('"Hello, ""world"""');
  });

  it('generates URL-safe slugs and handles blank optional numeric inputs cleanly', () => {
    expect(slugify('  Niacinamide + Zinc Serum (30 ml)  ')).toBe('niacinamide-zinc-serum-30-ml');

    const parsedProduct = productSchema.parse({
      name: 'Barrier Repair Cream',
      slug: 'barrier-repair-cream',
      brandId: 'brand-1',
      categoryId: 'cat-1',
      shortDescription: 'Ceramide barrier cream',
      description: 'Deep hydration formula with five ceramides for sensitive skin.',
      defaultSku: 'ALR-BRC-50',
      defaultVariantLabel: '50 g',
      defaultBasePrice: 899,
      defaultMrp: '',
    });
    expect(parsedProduct.defaultMrp).toBeUndefined();

    expect(() =>
      productVariantSchema.parse({
        sku: 'ALR-BRC-100',
        label: '100 g',
        basePrice: 1299,
        mrp: 999,
      }),
    ).toThrow(/MRP cannot be lower than Base Price/i);

    const parsedCoupon = couponSchema.parse({
      code: ' glow10 ',
      title: 'Welcome 10%',
      discountType: 'percentage',
      discountValue: 10,
      maxDiscountAmount: '',
      usageLimit: '',
    });
    expect(parsedCoupon.code).toBe('GLOW10');
    expect(parsedCoupon.maxDiscountAmount).toBeUndefined();
    expect(parsedCoupon.usageLimit).toBeUndefined();
  });
});
