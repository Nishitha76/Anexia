import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  computeReviewSummary,
  getEffectiveVariantPrice,
  getVariantDiscountPercent,
} from '@/lib/storefrontPricing';
import { CustomerProvider } from '@/features/storefront/context/CustomerContext';
import { CartProvider } from '@/features/storefront/context/CartContext';
import { StorefrontLayout } from '@/features/storefront/components/StorefrontLayout';
import { ProductDetailPage } from '@/features/storefront/pages/ProductDetailPage';
import { CheckoutPage } from '@/features/storefront/pages/CheckoutPage';
import { OrderDetailPage } from '@/features/storefront/pages/OrderDetailPage';
import * as storefrontService from '@/services/storefrontService';
import * as customerAccountService from '@/services/customerAccountService';
import * as paymentService from '@/services/paymentService';
import type { StorefrontProduct } from '@/types/storefront';

const SAMPLE_PRODUCT: StorefrontProduct = {
  id: 'prod-1',
  brandId: 'brand-1',
  brandName: 'ANEXIA',
  brandSlug: 'anexia',
  categoryId: 'cat-1',
  categoryName: 'Serums',
  categorySlug: 'serums',
  parentCategoryId: null,
  slug: 'barrier-serum',
  name: 'Barrier Glow Serum',
  shortDescription: 'Hydrating daily serum',
  description: 'Formulated for humid Indian weather with multi-weight hydration.',
  ingredientsFull: 'Aqua, Niacinamide, Glycerin',
  directionsForUse: 'Apply 2 drops morning and evening.',
  intendedUse: 'Daily facial serum',
  skinTypeNotes: 'All skin types',
  warnings: 'Patch test before use.',
  storageInstructions: 'Store below 25C away from sunlight.',
  isFeatured: true,
  createdAt: '2026-12-04T00:00:00Z',
  ratingAverage: 4.5,
  reviewCount: 2,
  images: [],
  variants: [
    {
      id: 'var-30',
      productId: 'prod-1',
      sku: 'ALR-SRM-30',
      label: '30 ml',
      sizeOrVolume: '30 ml',
      shadeOrFinish: '',
      currency: 'INR',
      basePrice: 799,
      mrp: 999,
      salePrice: null,
      saleStartsAt: null,
      saleEndsAt: null,
      weightGrams: 85,
      isDefault: true,
      inStock: true,
      stockStatus: 'in_stock',
      maxOrderable: 5,
      attributes: [],
    },
    {
      id: 'var-50',
      productId: 'prod-1',
      sku: 'ALR-SRM-50',
      label: '50 ml',
      sizeOrVolume: '50 ml',
      shadeOrFinish: '',
      currency: 'INR',
      basePrice: 1199,
      mrp: 1399,
      salePrice: null,
      saleStartsAt: null,
      saleEndsAt: null,
      weightGrams: 120,
      isDefault: false,
      inStock: false,
      stockStatus: 'out_of_stock',
      maxOrderable: 0,
      attributes: [],
    },
  ],
};

function renderWithProviders(initialPath: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <CustomerProvider>
        <CartProvider>
          <MemoryRouter initialEntries={[initialPath]}>
            <Routes>
              <Route path="/" element={<StorefrontLayout />}>
                <Route path="product/:slug" element={<ProductDetailPage />} />
                <Route path="checkout" element={<CheckoutPage />} />
                <Route path="account/orders/:orderNumber" element={<OrderDetailPage />} />
                <Route path="login" element={<h1>Sign In Page</h1>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </CartProvider>
      </CustomerProvider>
    </QueryClientProvider>,
  );
}

describe('ANEXIA Phase 2 Storefront Pricing, PDP, Auth Guard & Checkout', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.spyOn(storefrontService, 'getStorefrontOverview').mockResolvedValue({
      settings: {
        storeName: 'ANEXIA',
        defaultCurrency: 'INR',
        locale: 'en-IN',
        timezone: 'Asia/Kolkata',
        seoDefaultTitle: 'ANEXIA',
        seoDefaultDescription: 'Skincare',
      },
      categories: [],
      brands: [],
      banners: [],
      featuredProducts: [],
      approvedReviews: [],
      journalPosts: [],
      publicCoupons: [],
      shippingRules: [],
    });
  });

  it('respects active sale windows, avoids false MRP discounts, and aggregates only approved reviews', () => {
    const now = new Date('2026-12-04T12:00:00Z');
    expect(
      getEffectiveVariantPrice(
        {
          basePrice: 1000,
          salePrice: 800,
          saleStartsAt: '2026-12-01T00:00:00Z',
          saleEndsAt: '2026-12-10T00:00:00Z',
        },
        now,
      ),
    ).toBe(800);

    expect(
      getEffectiveVariantPrice(
        {
          basePrice: 1000,
          salePrice: 800,
          saleStartsAt: '2026-12-05T00:00:00Z',
          saleEndsAt: '2026-12-10T00:00:00Z',
        },
        now,
      ),
    ).toBe(1000);

    expect(
      getVariantDiscountPercent(
        { basePrice: 800, mrp: 700, salePrice: null, saleStartsAt: null, saleEndsAt: null },
        now,
      ),
    ).toBeNull();

    expect(
      computeReviewSummary([
        { rating: 5, moderationStatus: 'approved' },
        { rating: 4, moderationStatus: 'approved' },
        { rating: 1, moderationStatus: 'rejected' },
        { rating: 1, moderationStatus: 'pending' },
      ]),
    ).toEqual({ average: 4.5, count: 2 });
  });

  it('switches variants on PDP, disables out-of-stock option purchase, and opens bag on add', async () => {
    const user = userEvent.setup();
    vi.spyOn(customerAccountService, 'getCustomerAuthSession').mockResolvedValue(null);
    vi.spyOn(storefrontService, 'getStorefrontProductBySlug').mockResolvedValue({
      product: SAMPLE_PRODUCT,
      reviews: [],
      relatedProducts: [],
    });

    renderWithProviders('/product/barrier-serum');

    expect(await screen.findByRole('heading', { name: 'Barrier Glow Serum' })).toBeInTheDocument();
    expect(screen.getByText('ALR-SRM-30')).toBeInTheDocument();

    const addBtn = screen.getByRole('button', { name: /add to bag/i });
    expect(addBtn).toBeEnabled();

    await user.click(screen.getByRole('button', { name: /50 ml \(out of stock\)/i }));
    expect(screen.getByText('ALR-SRM-50')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^out of stock$/i })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /^30 ml$/i }));
    await user.click(screen.getByRole('button', { name: /add to bag/i }));
    expect(await screen.findByRole('dialog', { name: /shopping bag/i })).toBeInTheDocument();
  });

  it('blocks unauthenticated access to /checkout and protected order details', async () => {
    vi.spyOn(customerAccountService, 'getCustomerAuthSession').mockResolvedValue(null);

    renderWithProviders('/checkout');
    expect(
      await screen.findByRole('heading', { name: /sign in to checkout/i }),
    ).toBeInTheDocument();

    renderWithProviders('/account/orders/ALR-261204-AAAAAA');
    expect(await screen.findByRole('heading', { name: /sign in page/i })).toBeInTheDocument();
  });

  it('renders payment-not-integrated server checkout and submits idempotent order', async () => {
    const user = userEvent.setup();
    vi.spyOn(customerAccountService, 'getCustomerAuthSession').mockResolvedValue({
      authUserId: 'auth-1',
      customerId: 'cust-1',
      email: 'customer@example.in',
      fullName: 'Aarav Mehta',
      phone: '9876543210',
    });
    vi.spyOn(customerAccountService, 'listCustomerWishlist').mockResolvedValue([]);
    vi.spyOn(customerAccountService, 'fetchDbCartLines').mockResolvedValue([
      {
        variantId: 'var-30',
        productId: 'prod-1',
        productSlug: 'barrier-serum',
        productName: 'Barrier Glow Serum',
        variantLabel: '30 ml',
        sku: 'ALR-SRM-30',
        imageUrl: '',
        imageAlt: 'Barrier Glow Serum',
        unitPrice: 799,
        mrp: 999,
        currency: 'INR',
        quantity: 1,
        maxOrderable: 5,
        inStock: true,
        isAvailable: true,
      },
    ]);
    vi.spyOn(customerAccountService, 'listCustomerAddresses').mockResolvedValue([
      {
        id: 'addr-1',
        customerId: 'cust-1',
        label: 'Home',
        recipientName: 'Aarav Mehta',
        phone: '9876543210',
        line1: '42 Marine Drive',
        line2: '',
        city: 'Mumbai',
        state: 'Maharashtra',
        postalCode: '400001',
        countryCode: 'IN',
        isDefault: true,
      },
    ]);
    vi.spyOn(customerAccountService, 'previewCustomerCheckout').mockResolvedValue({
      items: [
        {
          variantId: 'var-30',
          productId: 'prod-1',
          productName: 'Barrier Glow Serum',
          productSlug: 'barrier-serum',
          variantLabel: '30 ml',
          sku: 'ALR-SRM-30',
          quantity: 1,
          unitPrice: 799,
          mrp: 999,
          lineTotal: 799,
          availableQty: 5,
          isAvailable: true,
        },
      ],
      subtotal: 799,
      discount: 0,
      couponValid: false,
      couponCode: null,
      couponReason: null,
      shipping: 0,
      shippingNote: 'Pending configuration',
      tax: 0,
      taxConfigured: false,
      taxLines: [],
      total: 799,
      hasUnavailableItems: false,
    });
    const configSpy = vi.spyOn(paymentService, 'getPublicPaymentConfig').mockResolvedValue({
      provider: 'razorpay',
      gatewayEnabled: true,
      gatewayMode: 'test',
      razorpayConfigured: true,
      publicKeyId: 'rzp_test_mock_key',
      currency: 'INR',
      captureMode: 'automatic',
      codEnabled: false,
      codMinOrderInr: 0,
      codMaxOrderInr: null,
      codFeeInr: 0,
    });
    const sessionSpy = vi.spyOn(paymentService, 'createRazorpayOrderSession').mockResolvedValue({
      orderId: 'ord-uuid-1',
      orderNumber: 'ALR-261204-XYZ123',
      razorpayOrderId: 'order_TestRzp123',
      keyId: 'rzp_test_mock_key',
      mode: 'test',
      amountPaise: 79900,
      currency: 'INR',
      prefill: { name: 'Riya Kapoor', email: 'riya@example.com', contact: '9876543210' },
    });
    const checkoutSpy = vi.spyOn(paymentService, 'openRazorpayStandardCheckout').mockResolvedValue({
      razorpay_order_id: 'order_TestRzp123',
      razorpay_payment_id: 'pay_TestRzp456',
      razorpay_signature: 'sig_mock_hex',
    });
    const verifySpy = vi.spyOn(paymentService, 'verifyRazorpayPayment').mockResolvedValue({
      verified: true,
      orderId: 'ord-uuid-1',
      orderNumber: 'ALR-261204-XYZ123',
      invoiceNumber: 'ALR-INV-000001',
    });

    renderWithProviders('/checkout');

    expect(
      await screen.findByRole('heading', { name: /2\. payment method/i }, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/card number/i)).not.toBeInTheDocument();
    expect(configSpy).toHaveBeenCalled();

    const submitBtn = await screen.findByRole('button', {
      name: /pay ₹799 with razorpay/i,
    });
    await user.click(submitBtn);

    expect(sessionSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        addressId: 'addr-1',
        idempotencyKey: expect.any(String),
      }),
    );
    expect(checkoutSpy).toHaveBeenCalled();
    expect(verifySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 'ord-uuid-1',
        razorpayOrderId: 'order_TestRzp123',
        razorpayPaymentId: 'pay_TestRzp456',
      }),
    );
  });
});
