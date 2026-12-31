export type CategorySlug = 'face-care' | 'body-care' | 'lip-care' | 'gift-sets';

export type OrderStatus =
  | 'pending_payment'
  | 'confirmed'
  | 'packed'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'refund_requested'
  | 'refunded';

export type PaymentStatus =
  'unpaid' | 'pending' | 'authorized' | 'captured' | 'failed' | 'refunded';

export type FulfilmentStatus = 'unfulfilled' | 'packed' | 'in_transit' | 'delivered' | 'returned';

export interface ProductCategory {
  id: string;
  name: string;
  slug: CategorySlug;
  subcategories: string[];
}

export interface ProductVariant {
  id: string;
  sku: string;
  label: string;
  priceInr: number;
  compareAtPriceInr?: number;
  stockCount: number;
  isAvailable: boolean;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  shortDescription: string;
  categorySlug: CategorySlug;
  subcategory: string;
  variants: ProductVariant[];
  ingredientsSummary: string;
  usageDirections: string;
  /** Clearly flags non-production placeholder/demo fixtures during Phase 1–2 setup. */
  isDemoSeed?: boolean;
}

export interface ServiceResult<T> {
  data: T;
  source: 'supabase' | 'demo_seed' | 'unconfigured';
  message?: string;
}
