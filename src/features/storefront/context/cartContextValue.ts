import { createContext, useContext } from 'react';
import type { CartLineItem, StorefrontProduct, StorefrontVariant } from '@/types/storefront';

export interface CartContextValue {
  items: CartLineItem[];
  isDrawerOpen: boolean;
  isSyncing: boolean;
  totalCount: number;
  subtotal: number;
  announcement: string;
  openDrawer: () => void;
  closeDrawer: () => void;
  addItem: (
    product: StorefrontProduct,
    variant: StorefrontVariant,
    quantity?: number,
  ) => Promise<boolean>;
  updateQuantity: (variantId: string, quantity: number) => Promise<void>;
  removeItem: (variantId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  refreshCart: () => Promise<void>;
}

export const CartContext = createContext<CartContextValue | null>(null);

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used inside CartProvider');
  }
  return ctx;
}
