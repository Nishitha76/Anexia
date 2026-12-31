import { createContext, useContext } from 'react';
import type { CustomerSessionUser, WishlistEntry } from '@/types/storefront';

export interface CustomerContextValue {
  customer: CustomerSessionUser | null;
  isLoading: boolean;
  wishlistIds: string[];
  wishlistEntries: WishlistEntry[];
  recentlyViewedSlugs: string[];
  toggleWishlist: (
    productId: string,
    variantId?: string | null,
  ) => Promise<'added' | 'removed' | 'auth_required'>;
  isWishlisted: (productId: string) => boolean;
  recordViewed: (slug: string) => void;
  loginCustomer: (email: string, password: string) => Promise<CustomerSessionUser>;
  registerCustomer: (params: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
  }) => Promise<{ confirmationRequired: boolean }>;
  refreshProfile: () => Promise<void>;
  refreshWishlist: () => Promise<void>;
  logoutCustomer: () => Promise<void>;
}

export const CustomerContext = createContext<CustomerContextValue | null>(null);

export function useCustomer(): CustomerContextValue {
  const ctx = useContext(CustomerContext);
  if (!ctx) {
    throw new Error('useCustomer must be used inside CustomerProvider');
  }
  return ctx;
}
