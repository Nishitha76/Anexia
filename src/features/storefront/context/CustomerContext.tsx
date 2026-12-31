import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import {
  addCustomerWishlistItem,
  getCustomerAuthSession,
  listCustomerWishlist,
  removeCustomerWishlistItem,
  registerCustomerAccount,
  signInCustomerAccount,
  signOutCustomerAccount,
} from '@/services/customerAccountService';
import type { CustomerSessionUser, WishlistEntry } from '@/types/storefront';
import { CustomerContext } from './customerContextValue';

const RECENT_KEY = 'anexia_recently_viewed_v1';

function readRecentSlugs(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function CustomerProvider({ children }: { children: ReactNode }) {
  const [customer, setCustomer] = useState<CustomerSessionUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [wishlistEntries, setWishlistEntries] = useState<WishlistEntry[]>([]);
  const [recentlyViewedSlugs, setRecentlyViewedSlugs] = useState<string[]>(readRecentSlugs);

  const loadWishlistFor = useCallback(async (sessionUser: CustomerSessionUser | null) => {
    if (!sessionUser) {
      setWishlistEntries([]);
      return;
    }
    try {
      const entries = await listCustomerWishlist(sessionUser.customerId);
      setWishlistEntries(entries);
    } catch {
      setWishlistEntries([]);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    const session = await getCustomerAuthSession();
    setCustomer(session);
    await loadWishlistFor(session);
  }, [loadWishlistFor]);

  useEffect(() => {
    let active = true;
    getCustomerAuthSession()
      .then((session) => {
        if (!active) return;
        setCustomer(session);
        void loadWishlistFor(session);
      })
      .catch(() => {
        if (active) setCustomer(null);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    const sub = supabase?.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setCustomer(null);
        setWishlistEntries([]);
      }
    });

    return () => {
      active = false;
      sub?.data.subscription.unsubscribe();
    };
  }, [loadWishlistFor]);

  useEffect(() => {
    try {
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(recentlyViewedSlugs));
    } catch {
      // Ignore storage quota issues safely
    }
  }, [recentlyViewedSlugs]);

  const wishlistIds = wishlistEntries.map((w) => w.productId);

  const refreshWishlist = useCallback(async () => {
    await loadWishlistFor(customer);
  }, [customer, loadWishlistFor]);

  const toggleWishlist = useCallback(
    async (
      productId: string,
      variantId?: string | null,
    ): Promise<'added' | 'removed' | 'auth_required'> => {
      if (!customer) {
        return 'auth_required';
      }
      const exists = wishlistEntries.some((w) => w.productId === productId);
      if (exists) {
        await removeCustomerWishlistItem(customer.customerId, productId);
        await loadWishlistFor(customer);
        return 'removed';
      }
      await addCustomerWishlistItem(customer.customerId, productId, variantId);
      await loadWishlistFor(customer);
      return 'added';
    },
    [customer, wishlistEntries, loadWishlistFor],
  );

  const isWishlisted = useCallback(
    (productId: string) => wishlistEntries.some((w) => w.productId === productId),
    [wishlistEntries],
  );

  const recordViewed = useCallback((slug: string) => {
    setRecentlyViewedSlugs((prev) => [slug, ...prev.filter((s) => s !== slug)].slice(0, 6));
  }, []);

  const loginCustomer = useCallback(
    async (email: string, password: string) => {
      const user = await signInCustomerAccount(email, password);
      setCustomer(user);
      await loadWishlistFor(user);
      return user;
    },
    [loadWishlistFor],
  );

  const registerCustomer = useCallback(
    async (params: { email: string; password: string; fullName: string; phone?: string }) => {
      const res = await registerCustomerAccount(params);
      if (res.session) {
        setCustomer(res.session);
        await loadWishlistFor(res.session);
      }
      return { confirmationRequired: res.confirmationRequired };
    },
    [loadWishlistFor],
  );

  const logoutCustomer = useCallback(async () => {
    await signOutCustomerAccount();
    setCustomer(null);
    setWishlistEntries([]);
  }, []);

  return (
    <CustomerContext.Provider
      value={{
        customer,
        isLoading,
        wishlistIds,
        wishlistEntries,
        recentlyViewedSlugs,
        toggleWishlist,
        isWishlisted,
        recordViewed,
        loginCustomer,
        registerCustomer,
        refreshProfile,
        refreshWishlist,
        logoutCustomer,
      }}
    >
      {children}
    </CustomerContext.Provider>
  );
}
