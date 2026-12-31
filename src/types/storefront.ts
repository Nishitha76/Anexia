import type { OrderStatus, PaymentStatus, FulfilmentStatus } from '@/types/admin';

export interface StorefrontSettings {
  storeName: string;
  defaultCurrency: string;
  locale: string;
  timezone: string;
  seoDefaultTitle: string;
  seoDefaultDescription: string;
}

export interface StorefrontCategory {
  id: string;
  parentId: string | null;
  slug: string;
  name: string;
  description: string;
  imageStoragePath: string;
  sortOrder: number;
}

export interface StorefrontBrand {
  id: string;
  slug: string;
  name: string;
  description: string;
  logoStoragePath: string;
  isStoreBrand: boolean;
}

export interface StorefrontBanner {
  id: string;
  slot: 'announcement' | 'hero' | 'editorial_story' | 'ingredient_spotlight';
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaUrl: string;
  imageStoragePath: string;
  imageAlt: string;
  sortOrder: number;
  startsAt: string | null;
  endsAt: string | null;
}

export interface StorefrontVariantAttribute {
  attributeCode: string;
  attributeName: string;
  value: string;
  swatchHex: string | null;
}

export interface StorefrontVariant {
  id: string;
  productId: string;
  sku: string;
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
  inStock: boolean;
  stockStatus: 'in_stock' | 'low_stock' | 'out_of_stock';
  maxOrderable: number;
  attributes: StorefrontVariantAttribute[];
}

export interface StorefrontProductImage {
  id: string;
  productId: string;
  variantId: string | null;
  storageBucket: string;
  storagePath: string;
  altText: string;
  sortOrder: number;
  isPrimary: boolean;
}

export interface StorefrontProduct {
  id: string;
  brandId: string;
  brandName: string;
  brandSlug: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  parentCategoryId: string | null;
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  ingredientsFull: string;
  directionsForUse: string;
  intendedUse: string;
  skinTypeNotes: string;
  warnings: string;
  storageInstructions: string;
  isFeatured: boolean;
  createdAt: string;
  variants: StorefrontVariant[];
  images: StorefrontProductImage[];
  ratingAverage: number | null;
  reviewCount: number;
}

export interface StorefrontReview {
  id: string;
  productId: string;
  productName?: string;
  productSlug?: string;
  customerId: string | null;
  authorName: string;
  rating: number;
  title: string;
  body: string;
  isVerifiedPurchase: boolean;
  moderationStatus: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export interface StorefrontCouponOffer {
  id: string;
  code: string;
  title: string;
  description: string;
  discountType: 'fixed' | 'percentage';
  discountValue: number;
  currency: string;
  minOrderAmount: number;
  maxDiscountAmount: number | null;
  firstOrderOnly: boolean;
  endsAt: string | null;
}

export interface StorefrontContentPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  bodyMarkdown: string;
  coverImagePath: string;
  coverImageAlt: string;
  categoryLabel: string;
  authorName: string;
  publishedAt: string | null;
}

export interface StorefrontShippingRule {
  id: string;
  zoneName: string;
  ruleName: string;
  currency: string;
  flatRate: number;
  freeShippingThreshold: number | null;
  handlingNote: string;
}

export interface CustomerSessionUser {
  authUserId: string;
  customerId: string;
  email: string;
  fullName: string;
  phone: string;
}

export interface CustomerAddress {
  id: string;
  customerId: string;
  label: string;
  recipientName: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  postalCode: string;
  countryCode: string;
  isDefault: boolean;
}

export interface CartLineItem {
  variantId: string;
  productId: string;
  productSlug: string;
  productName: string;
  variantLabel: string;
  sku: string;
  imageUrl: string;
  imageAlt: string;
  unitPrice: number;
  mrp: number | null;
  currency: string;
  quantity: number;
  maxOrderable: number;
  inStock: boolean;
  isAvailable: boolean;
}

export interface WishlistEntry {
  id: string;
  productId: string;
  variantId: string | null;
  createdAt: string;
  product: StorefrontProduct;
}

export interface CheckoutTaxLine {
  componentCode: string;
  componentName: string;
  ratePercent: number;
  taxableAmount: number;
  taxAmount: number;
}

export interface CheckoutPreview {
  items: Array<{
    variantId: string;
    productId: string;
    productName: string;
    productSlug: string;
    variantLabel: string;
    sku: string;
    quantity: number;
    unitPrice: number;
    mrp: number | null;
    lineTotal: number;
    availableQty: number;
    isAvailable: boolean;
  }>;
  subtotal: number;
  subtotalPaise?: number;
  discount: number;
  discountPaise?: number;
  couponValid: boolean;
  couponCode: string | null;
  couponReason: string | null;
  shipping: number;
  shippingPaise?: number;
  shippingNote: string;
  tax: number;
  taxPaise?: number;
  taxConfigured: boolean;
  taxPricingMode?: 'exclusive' | 'inclusive';
  gstSupplyType?: 'none' | 'intrastate' | 'interstate';
  taxLines: CheckoutTaxLine[];
  total: number;
  totalPaise?: number;
  hasUnavailableItems: boolean;
  pincodeServiceable?: boolean;
  pincodeMessage?: string;
  codAllowedForAddress?: boolean;
}

export interface CustomerOrderSummary {
  orderNumber: string;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  fulfilmentStatus: FulfilmentStatus;
  subtotalAmount: number;
  discountAmount: number;
  shippingAmount: number;
  taxAmount: number;
  totalAmount: number;
  currency: string;
  couponCode: string | null;
  createdAt: string;
}

export interface CustomerOrderDetail extends CustomerOrderSummary {
  id?: string;
  paymentMethod?: string;
  gstSupplyType?: string;
  taxPricingMode?: string;
  invoiceNumber?: string | null;
  invoiceAvailable?: boolean;
  razorpayOrderId?: string | null;
  razorpayPaymentId?: string | null;
  address: {
    recipientName: string;
    phone: string;
    line1: string;
    line2: string;
    city: string;
    state: string;
    postalCode: string;
    countryCode: string;
  } | null;
  items: Array<{
    id: string;
    productId: string | null;
    variantId: string | null;
    productName: string;
    variantLabel: string;
    sku: string;
    hsnSacCode?: string;
    gstRatePercent?: number;
    quantity: number;
    unitPrice: number;
    mrp: number | null;
    lineTotal: number;
  }>;
  taxLines: CheckoutTaxLine[];
  events: Array<{
    id: string;
    fromStatus: OrderStatus | null;
    toStatus: OrderStatus;
    note: string;
    createdAt: string;
  }>;
  shipments: Array<{
    id: string;
    carrierName: string;
    trackingNumber: string;
    trackingUrl: string;
    status: string;
    dispatchedAt: string | null;
    deliveredAt: string | null;
  }>;
}
