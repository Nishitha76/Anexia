import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getEffectiveVariantPrice } from '@/lib/storefrontPricing';
import {
  clearDbCart,
  fetchDbCartLines,
  hydrateVariantLines,
  mergeGuestEntriesIntoDbCart,
  setDbCartItemQty,
} from '@/services/customerAccountService';
import { resolveStorageMediaUrl } from '@/services/storefrontService';
import type { CartLineItem, StorefrontProduct, StorefrontVariant } from '@/types/storefront';
import { useCustomer } from './customerContextValue';
import { CartContext } from './cartContextValue';

const GUEST_CART_KEY = 'anexia_guest_bag_v2';

interface GuestEntry {
  variantId: string;
  quantity: number;
}

function readGuestEntries(): GuestEntry[] {
  try {
    const raw = window.localStorage.getItem(GUEST_CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is GuestEntry =>
        Boolean(x) &&
        typeof (x as GuestEntry).variantId === 'string' &&
        typeof (x as GuestEntry).quantity === 'number' &&
        (x as GuestEntry).quantity > 0,
    );
  } catch {
    return [];
  }
}

function writeGuestEntries(entries: GuestEntry[]) {
  try {
    window.localStorage.setItem(GUEST_CART_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota issues safely
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { customer } = useCustomer();
  const [items, setItems] = useState<CartLineItem[]>([]);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  const refreshCart = useCallback(async () => {
    setIsSyncing(true);
    try {
      if (customer) {
        const guest = readGuestEntries();
        if (guest.length > 0) {
          const merged = await mergeGuestEntriesIntoDbCart(customer.customerId, guest);
          writeGuestEntries([]);
          setItems(merged);
        } else {
          const lines = await fetchDbCartLines(customer.customerId);
          setItems(lines);
        }
      } else {
        const guest = readGuestEntries();
        if (guest.length === 0) {
          setItems([]);
        } else {
          const hydrated = await hydrateVariantLines(guest);
          setItems(hydrated);
        }
      }
    } catch {
      // Preserve UI stability if network/DB hydration temporarily fails
    } finally {
      setIsSyncing(false);
    }
  }, [customer]);

  useEffect(() => {
    refreshCart();
  }, [refreshCart]);

  const addItem = useCallback(
    async (
      product: StorefrontProduct,
      variant: StorefrontVariant,
      quantity = 1,
    ): Promise<boolean> => {
      if (!variant.inStock || variant.maxOrderable < 1 || quantity < 1) {
        setAnnouncement(`${product.name} (${variant.label}) is currently out of stock.`);
        return false;
      }

      const existing = items.find((i) => i.variantId === variant.id);
      const nextQty = Math.min(variant.maxOrderable, (existing?.quantity ?? 0) + quantity);
      if (existing && nextQty <= existing.quantity) {
        setAnnouncement(`Maximum available stock reached for ${product.name}.`);
        return false;
      }

      if (customer) {
        await setDbCartItemQty(customer.customerId, variant.id, nextQty);
        await refreshCart();
      } else {
        const guest = readGuestEntries();
        const nextGuest = guest.some((g) => g.variantId === variant.id)
          ? guest.map((g) => (g.variantId === variant.id ? { ...g, quantity: nextQty } : g))
          : [...guest, { variantId: variant.id, quantity: nextQty }];
        writeGuestEntries(nextGuest);

        const primaryImg =
          product.images.find((i) => i.variantId === variant.id) ?? product.images[0];
        const optimisticLine: CartLineItem = {
          variantId: variant.id,
          productId: product.id,
          productSlug: product.slug,
          productName: product.name,
          variantLabel: variant.label,
          sku: variant.sku,
          imageUrl: primaryImg
            ? resolveStorageMediaUrl(primaryImg.storageBucket, primaryImg.storagePath)
            : '',
          imageAlt: primaryImg?.altText || product.name,
          unitPrice: getEffectiveVariantPrice(variant),
          mrp: variant.mrp,
          currency: variant.currency,
          quantity: nextQty,
          maxOrderable: variant.maxOrderable,
          inStock: variant.inStock,
          isAvailable: true,
        };
        setItems((prev) =>
          prev.some((i) => i.variantId === variant.id)
            ? prev.map((i) => (i.variantId === variant.id ? optimisticLine : i))
            : [...prev, optimisticLine],
        );
      }

      setAnnouncement(`Added ${product.name} (${variant.label}) to your bag.`);
      setIsDrawerOpen(true);
      return true;
    },
    [customer, items, refreshCart],
  );

  const updateQuantity = useCallback(
    async (variantId: string, quantity: number) => {
      if (quantity < 1) {
        if (customer) {
          await setDbCartItemQty(customer.customerId, variantId, 0);
          await refreshCart();
        } else {
          const next = readGuestEntries().filter((g) => g.variantId !== variantId);
          writeGuestEntries(next);
          setItems((prev) => prev.filter((i) => i.variantId !== variantId));
        }
        setAnnouncement('Item removed from bag.');
        return;
      }

      const line = items.find((i) => i.variantId === variantId);
      const bounded = line ? Math.min(line.maxOrderable || 1, quantity) : quantity;
      if (customer) {
        await setDbCartItemQty(customer.customerId, variantId, bounded);
        await refreshCart();
      } else {
        const next = readGuestEntries().map((g) =>
          g.variantId === variantId ? { ...g, quantity: bounded } : g,
        );
        writeGuestEntries(next);
        setItems((prev) =>
          prev.map((i) => (i.variantId === variantId ? { ...i, quantity: bounded } : i)),
        );
      }
    },
    [customer, items, refreshCart],
  );

  const removeItem = useCallback(
    async (variantId: string) => {
      if (customer) {
        await setDbCartItemQty(customer.customerId, variantId, 0);
        await refreshCart();
      } else {
        const next = readGuestEntries().filter((g) => g.variantId !== variantId);
        writeGuestEntries(next);
        setItems((prev) => prev.filter((i) => i.variantId !== variantId));
      }
      setAnnouncement('Item removed from bag.');
    },
    [customer, refreshCart],
  );

  const clearCart = useCallback(async () => {
    writeGuestEntries([]);
    if (customer) {
      await clearDbCart(customer.customerId);
    }
    setItems([]);
  }, [customer]);

  const totalCount = useMemo(() => items.reduce((sum, i) => sum + i.quantity, 0), [items]);
  const subtotal = useMemo(
    () => items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0),
    [items],
  );

  return (
    <CartContext.Provider
      value={{
        items,
        isDrawerOpen,
        isSyncing,
        totalCount,
        subtotal,
        announcement,
        openDrawer: () => setIsDrawerOpen(true),
        closeDrawer: () => setIsDrawerOpen(false),
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
        refreshCart,
      }}
    >
      {children}
      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>
    </CartContext.Provider>
  );
}
