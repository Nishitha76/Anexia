import {
  STANDALONE_COUPONS,
  STANDALONE_PRODUCTS,
  STANDALONE_SHIPPING_RULES,
  hydrateStandaloneCartLines,
} from '@/lib/standaloneCatalogue';
import type {
  CartLineItem,
  CheckoutPreview,
  CustomerAddress,
  CustomerOrderDetail,
  CustomerOrderSummary,
  CustomerSessionUser,
  WishlistEntry,
} from '@/types/storefront';

const ACCOUNTS_KEY = 'anexia_standalone_accounts_v1';
const SESSION_KEY = 'anexia_standalone_session_v1';
const ADDRESSES_KEY = 'anexia_standalone_addresses_v1';
const CARTS_KEY = 'anexia_standalone_carts_v1';
const WISHLISTS_KEY = 'anexia_standalone_wishlists_v1';
const ORDERS_KEY = 'anexia_standalone_orders_v1';

interface StoredAccount {
  customerId: string;
  authUserId: string;
  email: string;
  fullName: string;
  phone: string;
  passwordDigest: string;
  createdAt: string;
}

interface StoredCartEntry {
  variantId: string;
  quantity: number;
}

interface StoredWishlistEntry {
  id: string;
  customerId: string;
  productId: string;
  variantId: string | null;
  createdAt: string;
}

interface StoredOrderRecord {
  customerId: string;
  idempotencyKey?: string;
  detail: CustomerOrderDetail;
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function createId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 12)
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}-${rand}`;
}

function hashSecret(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `h_${(hash >>> 0).toString(16)}`;
}

function toSessionUser(acc: StoredAccount): CustomerSessionUser {
  return {
    authUserId: acc.authUserId,
    customerId: acc.customerId,
    email: acc.email,
    fullName: acc.fullName,
    phone: acc.phone,
  };
}

function requireActiveAccount(): StoredAccount {
  const session = getStandaloneSession();
  if (!session) {
    throw new Error('Please sign in to your ANEXIA account to continue.');
  }
  const accounts = readJson<StoredAccount[]>(ACCOUNTS_KEY, []);
  const match = accounts.find((a) => a.customerId === session.customerId);
  if (!match) {
    throw new Error('Customer account session not found.');
  }
  return match;
}

function buildOrderNumber(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `ANX-${yy}${mm}${dd}-${suffix}`;
}

export function getStandaloneSession(): CustomerSessionUser | null {
  const customerId = readJson<string | null>(SESSION_KEY, null);
  if (!customerId) return null;
  const accounts = readJson<StoredAccount[]>(ACCOUNTS_KEY, []);
  const account = accounts.find((a) => a.customerId === customerId);
  return account ? toSessionUser(account) : null;
}

export function signInStandaloneAccount(email: string, password: string): CustomerSessionUser {
  const normalized = email.trim().toLowerCase();
  const accounts = readJson<StoredAccount[]>(ACCOUNTS_KEY, []);
  const account = accounts.find((a) => a.email === normalized);
  if (!account || account.passwordDigest !== hashSecret(password)) {
    throw new Error('Invalid email or password.');
  }
  writeJson(SESSION_KEY, account.customerId);
  return toSessionUser(account);
}

export function registerStandaloneAccount(input: {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
}): { session: CustomerSessionUser; confirmationRequired: false } {
  const normalized = input.email.trim().toLowerCase();
  const accounts = readJson<StoredAccount[]>(ACCOUNTS_KEY, []);
  if (accounts.some((a) => a.email === normalized)) {
    throw new Error('An account with this email already exists. Please sign in.');
  }

  const created: StoredAccount = {
    customerId: createId('anx-cust'),
    authUserId: createId('anx-auth'),
    email: normalized,
    fullName: input.fullName.trim(),
    phone: input.phone?.trim() ?? '',
    passwordDigest: hashSecret(input.password),
    createdAt: new Date().toISOString(),
  };

  writeJson(ACCOUNTS_KEY, [...accounts, created]);
  writeJson(SESSION_KEY, created.customerId);
  return {
    session: toSessionUser(created),
    confirmationRequired: false,
  };
}

export function signOutStandaloneAccount(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

export function updateStandaloneProfile(input: {
  fullName: string;
  phone: string;
}): CustomerSessionUser {
  const active = requireActiveAccount();
  const accounts = readJson<StoredAccount[]>(ACCOUNTS_KEY, []);
  const updated: StoredAccount = {
    ...active,
    fullName: input.fullName.trim(),
    phone: input.phone.trim(),
  };
  writeJson(
    ACCOUNTS_KEY,
    accounts.map((a) => (a.customerId === active.customerId ? updated : a)),
  );
  return toSessionUser(updated);
}

export function listStandaloneAddresses(): CustomerAddress[] {
  const session = getStandaloneSession();
  if (!session) return [];
  const all = readJson<CustomerAddress[]>(ADDRESSES_KEY, []);
  return all
    .filter((a) => a.customerId === session.customerId)
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
}

export function saveStandaloneAddress(
  customerId: string,
  input: Omit<CustomerAddress, 'id' | 'customerId' | 'countryCode'>,
  addressId?: string,
): void {
  const all = readJson<CustomerAddress[]>(ADDRESSES_KEY, []);
  const baseList = input.isDefault
    ? all.map((a) => (a.customerId === customerId ? { ...a, isDefault: false } : a))
    : all;

  const nextRecord: CustomerAddress = {
    id: addressId || createId('anx-addr'),
    customerId,
    label: input.label.trim(),
    recipientName: input.recipientName.trim(),
    phone: input.phone.trim(),
    line1: input.line1.trim(),
    line2: input.line2.trim(),
    city: input.city.trim(),
    state: input.state.trim(),
    postalCode: input.postalCode.trim(),
    countryCode: 'IN',
    isDefault: input.isDefault,
  };

  if (addressId) {
    writeJson(
      ADDRESSES_KEY,
      baseList.map((a) =>
        a.id === addressId && a.customerId === customerId ? nextRecord : a,
      ),
    );
    return;
  }

  writeJson(ADDRESSES_KEY, [nextRecord, ...baseList]);
}

export function deleteStandaloneAddress(addressId: string): void {
  const active = requireActiveAccount();
  const all = readJson<CustomerAddress[]>(ADDRESSES_KEY, []);
  writeJson(
    ADDRESSES_KEY,
    all.filter((a) => !(a.id === addressId && a.customerId === active.customerId)),
  );
}

export function fetchStandaloneCustomerCartLines(customerId: string): CartLineItem[] {
  const carts = readJson<Record<string, StoredCartEntry[]>>(CARTS_KEY, {});
  return hydrateStandaloneCartLines(carts[customerId] ?? []);
}

export function mergeGuestEntriesIntoStandaloneCart(
  customerId: string,
  guestEntries: StoredCartEntry[],
): CartLineItem[] {
  const carts = readJson<Record<string, StoredCartEntry[]>>(CARTS_KEY, {});
  const existing = carts[customerId] ?? [];
  const merged = new Map<string, number>();

  for (const item of existing) {
    merged.set(item.variantId, item.quantity);
  }
  for (const g of guestEntries) {
    merged.set(g.variantId, Math.min(20, Math.max(1, (merged.get(g.variantId) ?? 0) + g.quantity)));
  }

  carts[customerId] = Array.from(merged.entries()).map(([variantId, quantity]) => ({
    variantId,
    quantity,
  }));
  writeJson(CARTS_KEY, carts);
  return hydrateStandaloneCartLines(carts[customerId]);
}

export function setStandaloneCartItemQty(
  customerId: string,
  variantId: string,
  quantity: number,
): void {
  const carts = readJson<Record<string, StoredCartEntry[]>>(CARTS_KEY, {});
  const current = carts[customerId] ?? [];

  if (quantity < 1) {
    carts[customerId] = current.filter((item) => item.variantId !== variantId);
  } else {
    const capped = Math.min(20, quantity);
    carts[customerId] = current.some((item) => item.variantId === variantId)
      ? current.map((item) => (item.variantId === variantId ? { ...item, quantity: capped } : item))
      : [...current, { variantId, quantity: capped }];
  }

  writeJson(CARTS_KEY, carts);
}

export function clearStandaloneCart(customerId: string): void {
  const carts = readJson<Record<string, StoredCartEntry[]>>(CARTS_KEY, {});
  carts[customerId] = [];
  writeJson(CARTS_KEY, carts);
}

export function listStandaloneWishlist(customerId: string): WishlistEntry[] {
  const all = readJson<StoredWishlistEntry[]>(WISHLISTS_KEY, []);
  return all
    .filter((entry) => entry.customerId === customerId)
    .map((entry): WishlistEntry | null => {
      const product = STANDALONE_PRODUCTS.find((p) => p.id === entry.productId);
      if (!product) return null;
      return {
        id: entry.id,
        productId: entry.productId,
        variantId: entry.variantId,
        createdAt: entry.createdAt,
        product,
      };
    })
    .filter((item): item is WishlistEntry => Boolean(item));
}

export function addStandaloneWishlistItem(
  customerId: string,
  productId: string,
  variantId?: string | null,
): void {
  const all = readJson<StoredWishlistEntry[]>(WISHLISTS_KEY, []);
  const exists = all.some((w) => w.customerId === customerId && w.productId === productId);
  if (exists) return;
  writeJson(WISHLISTS_KEY, [
    {
      id: createId('anx-wish'),
      customerId,
      productId,
      variantId: variantId ?? null,
      createdAt: new Date().toISOString(),
    },
    ...all,
  ]);
}

export function removeStandaloneWishlistItem(customerId: string, productId: string): void {
  const all = readJson<StoredWishlistEntry[]>(WISHLISTS_KEY, []);
  writeJson(
    WISHLISTS_KEY,
    all.filter((w) => !(w.customerId === customerId && w.productId === productId)),
  );
}

function evaluateCoupon(code: string | undefined, subtotal: number) {
  const clean = code?.trim().toUpperCase() ?? '';
  if (!clean) {
    return { discount: 0, couponValid: false, couponCode: null, couponReason: null };
  }
  const offer = STANDALONE_COUPONS.find((c) => c.code.toUpperCase() === clean);
  if (!offer) {
    return {
      discount: 0,
      couponValid: false,
      couponCode: clean,
      couponReason: `Coupon "${clean}" is not valid. Try WELCOME10.`,
    };
  }
  if (subtotal < offer.minOrderAmount) {
    return {
      discount: 0,
      couponValid: false,
      couponCode: offer.code,
      couponReason: `${offer.code} requires a minimum subtotal of ₹${offer.minOrderAmount}.`,
    };
  }
  const rawDiscount =
    offer.discountType === 'percentage'
      ? Math.round((subtotal * offer.discountValue) / 100)
      : offer.discountValue;
  const discount = offer.maxDiscountAmount
    ? Math.min(rawDiscount, offer.maxDiscountAmount)
    : rawDiscount;

  return {
    discount,
    couponValid: true,
    couponCode: offer.code,
    couponReason: `${offer.code} applied (-₹${discount}).`,
  };
}

export function previewStandaloneCheckout(params: {
  addressId?: string;
  couponCode?: string;
}): CheckoutPreview {
  const active = requireActiveAccount();
  const lines = fetchStandaloneCustomerCartLines(active.customerId);
  const items = lines.map((line) => ({
    variantId: line.variantId,
    productId: line.productId,
    productName: line.productName,
    productSlug: line.productSlug,
    variantLabel: line.variantLabel,
    sku: line.sku,
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    mrp: line.mrp,
    lineTotal: line.unitPrice * line.quantity,
    availableQty: line.maxOrderable,
    isAvailable: line.isAvailable,
  }));

  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const coupon = evaluateCoupon(params.couponCode, subtotal);
  const shippingRule = STANDALONE_SHIPPING_RULES[0];
  const freeThreshold = shippingRule?.freeShippingThreshold ?? 999;
  const shipping =
    items.length === 0 ? 0 : subtotal >= freeThreshold ? 0 : (shippingRule?.flatRate ?? 79);
  const shippingNote =
    shipping === 0
      ? `Free shipping applied on orders ₹${freeThreshold}+.`
      : `${shippingRule?.handlingNote ?? 'Standard shipping'} Free on orders ₹${freeThreshold}+.`;

  const total = Math.max(0, subtotal - coupon.discount + shipping);
  return {
    items,
    subtotal,
    discount: coupon.discount,
    couponValid: coupon.couponValid,
    couponCode: coupon.couponCode,
    couponReason: coupon.couponReason,
    shipping,
    shippingNote,
    tax: 0,
    taxConfigured: false,
    taxLines: [],
    total,
    hasUnavailableItems: items.some((item) => !item.isAvailable),
    pincodeServiceable: true,
    pincodeMessage: params.addressId
      ? 'Cash on Delivery (COD) available for this delivery address.'
      : undefined,
    codAllowedForAddress: true,
  };
}

export function placeStandaloneCodOrder(params: {
  addressId: string;
  couponCode?: string;
  idempotencyKey?: string;
}): {
  orderId: string;
  orderNumber: string;
  totalAmount: number;
  invoiceNumber: string | null;
} {
  const active = requireActiveAccount();
  const orders = readJson<StoredOrderRecord[]>(ORDERS_KEY, []);

  if (params.idempotencyKey) {
    const existing = orders.find(
      (o) => o.customerId === active.customerId && o.idempotencyKey === params.idempotencyKey,
    );
    if (existing) {
      return {
        orderId: existing.detail.id ?? createId('anx-ord'),
        orderNumber: existing.detail.orderNumber,
        totalAmount: existing.detail.totalAmount,
        invoiceNumber: null,
      };
    }
  }

  const address = listStandaloneAddresses().find((a) => a.id === params.addressId);
  if (!address) {
    throw new Error('Select a valid delivery address before placing your COD order.');
  }

  const preview = previewStandaloneCheckout({
    addressId: params.addressId,
    couponCode: params.couponCode,
  });
  if (preview.items.length === 0) {
    throw new Error('Your shopping bag is empty.');
  }

  const now = new Date().toISOString();
  const orderId = createId('anx-ord');
  const orderNumber = buildOrderNumber();

  const detail: CustomerOrderDetail = {
    id: orderId,
    orderNumber,
    orderStatus: 'confirmed',
    paymentStatus: 'cod_pending',
    fulfilmentStatus: 'unfulfilled',
    paymentMethod: 'cod',
    subtotalAmount: preview.subtotal,
    discountAmount: preview.discount,
    shippingAmount: preview.shipping,
    taxAmount: preview.tax,
    totalAmount: preview.total,
    currency: 'INR',
    couponCode: preview.couponValid ? preview.couponCode : null,
    createdAt: now,
    invoiceNumber: null,
    invoiceAvailable: false,
    address: {
      recipientName: address.recipientName,
      phone: address.phone,
      line1: address.line1,
      line2: address.line2,
      city: address.city,
      state: address.state,
      postalCode: address.postalCode,
      countryCode: address.countryCode,
    },
    items: preview.items.map((item, idx) => ({
      id: `${orderId}-item-${idx + 1}`,
      productId: item.productId,
      variantId: item.variantId,
      productName: item.productName,
      variantLabel: item.variantLabel,
      sku: item.sku,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      mrp: item.mrp,
      lineTotal: item.lineTotal,
    })),
    taxLines: [],
    events: [
      {
        id: createId('anx-ev'),
        fromStatus: null,
        toStatus: 'confirmed',
        note: 'Cash on Delivery order confirmed.',
        createdAt: now,
      },
    ],
    shipments: [],
  };

  writeJson(ORDERS_KEY, [
    {
      customerId: active.customerId,
      idempotencyKey: params.idempotencyKey,
      detail,
    },
    ...orders,
  ]);
  clearStandaloneCart(active.customerId);

  return {
    orderId,
    orderNumber,
    totalAmount: detail.totalAmount,
    invoiceNumber: null,
  };
}

export function listStandaloneOrders(): CustomerOrderSummary[] {
  const active = requireActiveAccount();
  const orders = readJson<StoredOrderRecord[]>(ORDERS_KEY, []);
  return orders
    .filter((o) => o.customerId === active.customerId)
    .map((o) => ({
      orderNumber: o.detail.orderNumber,
      orderStatus: o.detail.orderStatus,
      paymentStatus: o.detail.paymentStatus,
      fulfilmentStatus: o.detail.fulfilmentStatus,
      subtotalAmount: o.detail.subtotalAmount,
      discountAmount: o.detail.discountAmount,
      shippingAmount: o.detail.shippingAmount,
      taxAmount: o.detail.taxAmount,
      totalAmount: o.detail.totalAmount,
      currency: o.detail.currency,
      couponCode: o.detail.couponCode,
      createdAt: o.detail.createdAt,
    }));
}

export function getStandaloneOrderDetail(orderNumber: string): CustomerOrderDetail | null {
  const active = requireActiveAccount();
  const clean = orderNumber.trim();
  const orders = readJson<StoredOrderRecord[]>(ORDERS_KEY, []);
  const found = orders.find(
    (o) => o.customerId === active.customerId && o.detail.orderNumber === clean,
  );
  return found ? found.detail : null;
}
