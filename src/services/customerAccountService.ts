import { supabase } from '@/lib/supabase';
import { buildAppRedirectUrl } from '@/lib/appUrl';
import {
  addStandaloneWishlistItem,
  clearStandaloneCart,
  deleteStandaloneAddress,
  fetchStandaloneCustomerCartLines,
  getStandaloneOrderDetail,
  getStandaloneSession,
  listStandaloneAddresses,
  listStandaloneOrders,
  listStandaloneWishlist,
  mergeGuestEntriesIntoStandaloneCart,
  placeStandaloneCodOrder,
  previewStandaloneCheckout,
  registerStandaloneAccount,
  removeStandaloneWishlistItem,
  saveStandaloneAddress,
  setStandaloneCartItemQty,
  signInStandaloneAccount,
  signOutStandaloneAccount,
  updateStandaloneProfile,
} from '@/lib/standaloneAccountStore';
import { hydrateStandaloneCartLines } from '@/lib/standaloneCatalogue';
import { getEffectiveVariantPrice } from '@/lib/storefrontPricing';
import { getPublicStorageUrl } from '@/services/adminService';
import { hydrateProducts } from '@/services/storefrontService';
import type {
  CartLineItem,
  CheckoutPreview,
  CustomerAddress,
  CustomerOrderDetail,
  CustomerOrderSummary,
  CustomerSessionUser,
  WishlistEntry,
} from '@/types/storefront';

function requireSupabase() {
  if (!supabase) {
    throw new Error(
      'Supabase client is unconfigured. Configure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.',
    );
  }
  return supabase;
}

export async function getCustomerAuthSession(): Promise<CustomerSessionUser | null> {
  if (!supabase) return getStandaloneSession();
  const { data: userRes, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userRes.user) return null;

  const { data: profile, error: profErr } = await supabase.rpc('ensure_customer_profile', {
    p_full_name: null,
    p_phone: null,
  });
  if (profErr || !profile) return null;

  const row = profile as {
    id: string;
    email: string;
    full_name: string;
    phone: string;
  };
  return {
    authUserId: userRes.user.id,
    customerId: row.id,
    email: row.email,
    fullName: row.full_name,
    phone: row.phone,
  };
}

export async function signInCustomerAccount(
  email: string,
  password: string,
): Promise<CustomerSessionUser> {
  if (!supabase) {
    return signInStandaloneAccount(email, password);
  }
  const client = requireSupabase();
  const { error } = await client.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) {
    throw new Error('Invalid email or password, or email confirmation pending.');
  }
  const session = await getCustomerAuthSession();
  if (!session) {
    throw new Error('Unable to initialize customer profile after sign-in.');
  }
  return session;
}

export async function registerCustomerAccount(input: {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
}): Promise<{ session: CustomerSessionUser | null; confirmationRequired: boolean }> {
  if (!supabase) {
    return registerStandaloneAccount(input);
  }
  const client = requireSupabase();
  const { data, error } = await client.auth.signUp({
    email: input.email.trim().toLowerCase(),
    password: input.password,
    options: {
      data: {
        full_name: input.fullName.trim(),
        phone: input.phone?.trim() ?? '',
      },
    },
  });
  if (error) {
    throw new Error(error.message);
  }
  if (!data.session) {
    return { session: null, confirmationRequired: true };
  }
  const { data: profile } = await client.rpc('ensure_customer_profile', {
    p_full_name: input.fullName.trim(),
    p_phone: input.phone?.trim() ?? '',
  });
  if (!profile) {
    return { session: null, confirmationRequired: true };
  }
  const row = profile as { id: string; email: string; full_name: string; phone: string };
  return {
    session: {
      authUserId: data.user?.id ?? '',
      customerId: row.id,
      email: row.email,
      fullName: row.full_name,
      phone: row.phone,
    },
    confirmationRequired: false,
  };
}

export async function sendCustomerPasswordReset(email: string): Promise<void> {
  const client = requireSupabase();
  const redirectTo = buildAppRedirectUrl('/login');
  const { error } = await client.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    ...(redirectTo ? { redirectTo } : {}),
  });
  if (error) throw new Error(error.message);
}

export async function signOutCustomerAccount(): Promise<void> {
  if (!supabase) {
    signOutStandaloneAccount();
    return;
  }
  await supabase.auth.signOut();
}

export async function updateCustomerProfileDetails(input: {
  fullName: string;
  phone: string;
}): Promise<CustomerSessionUser> {
  if (!supabase) {
    return updateStandaloneProfile(input);
  }
  const client = requireSupabase();
  const { data, error } = await client.rpc('ensure_customer_profile', {
    p_full_name: input.fullName.trim(),
    p_phone: input.phone.trim(),
  });
  if (error || !data) throw new Error(error?.message || 'Unable to update profile');
  const { data: userRes } = await client.auth.getUser();
  const row = data as { id: string; email: string; full_name: string; phone: string };
  return {
    authUserId: userRes.user?.id ?? '',
    customerId: row.id,
    email: row.email,
    fullName: row.full_name,
    phone: row.phone,
  };
}

export async function listCustomerAddresses(): Promise<CustomerAddress[]> {
  if (!supabase) {
    return listStandaloneAddresses();
  }
  const client = requireSupabase();
  const { data, error } = await client
    .from('customer_addresses')
    .select(
      'id, customer_id, label, recipient_name, phone, line1, line2, city, state, postal_code, country_code, is_default',
    )
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((a) => ({
    id: a.id,
    customerId: a.customer_id,
    label: a.label,
    recipientName: a.recipient_name,
    phone: a.phone,
    line1: a.line1,
    line2: a.line2,
    city: a.city,
    state: a.state,
    postalCode: a.postal_code,
    countryCode: a.country_code,
    isDefault: Boolean(a.is_default),
  }));
}

export async function saveCustomerAddress(
  customerId: string,
  input: Omit<CustomerAddress, 'id' | 'customerId' | 'countryCode'>,
  addressId?: string,
): Promise<void> {
  if (!supabase) {
    saveStandaloneAddress(customerId, input, addressId);
    return;
  }
  const client = requireSupabase();
  if (input.isDefault) {
    await client
      .from('customer_addresses')
      .update({ is_default: false })
      .eq('customer_id', customerId);
  }
  const payload = {
    customer_id: customerId,
    label: input.label.trim(),
    recipient_name: input.recipientName.trim(),
    phone: input.phone.trim(),
    line1: input.line1.trim(),
    line2: input.line2.trim(),
    city: input.city.trim(),
    state: input.state.trim(),
    postal_code: input.postalCode.trim(),
    country_code: 'IN',
    is_default: input.isDefault,
  };
  if (addressId) {
    const { error } = await client
      .from('customer_addresses')
      .update(payload)
      .eq('id', addressId)
      .eq('customer_id', customerId);
    if (error) throw new Error(error.message);
    return;
  }
  const { error } = await client.from('customer_addresses').insert(payload);
  if (error) throw new Error(error.message);
}

export async function deleteCustomerAddress(addressId: string): Promise<void> {
  if (!supabase) {
    deleteStandaloneAddress(addressId);
    return;
  }
  const client = requireSupabase();
  const { error } = await client.from('customer_addresses').delete().eq('id', addressId);
  if (error) throw new Error(error.message);
}

async function ensureDbCartId(customerId: string): Promise<string> {
  const client = requireSupabase();
  const { data: existing } = await client
    .from('carts')
    .select('id')
    .eq('customer_id', customerId)
    .maybeSingle();
  if (existing?.id) return existing.id;

  const { data: created, error } = await client
    .from('carts')
    .insert({ customer_id: customerId })
    .select('id')
    .single();
  if (error || !created) throw new Error(error?.message || 'Unable to initialize cart');
  return created.id;
}

export async function hydrateVariantLines(
  entries: Array<{ variantId: string; quantity: number }>,
): Promise<CartLineItem[]> {
  if (entries.length === 0) return [];
  if (!supabase) {
    return hydrateStandaloneCartLines(entries);
  }
  const variantIds = Array.from(new Set(entries.map((e) => e.variantId)));

  const [{ data: variants, error }, { data: availRows }] = await Promise.all([
    supabase
      .from('product_variants')
      .select(
        'id, product_id, sku, label, currency, base_price, mrp, sale_price, sale_starts_at, sale_ends_at, is_active, products!inner(id, slug, name, status, product_images(storage_bucket, storage_path, alt_text, is_primary, sort_order))',
      )
      .in('id', variantIds),
    supabase.rpc('get_storefront_variant_availability', { p_variant_ids: variantIds }),
  ]);
  if (error) throw new Error(error.message);

  const availMap = new Map<string, { inStock: boolean; maxOrderable: number }>();
  for (const row of (availRows ?? []) as Array<{
    variant_id: string;
    in_stock: boolean;
    max_orderable: number;
  }>) {
    availMap.set(row.variant_id, {
      inStock: Boolean(row.in_stock),
      maxOrderable: Number(row.max_orderable ?? 0),
    });
  }

  const varById = new Map<string, Record<string, unknown>>();
  for (const v of (variants ?? []) as Record<string, unknown>[]) {
    varById.set(String(v.id), v);
  }

  return entries
    .map((entry): CartLineItem | null => {
      const v = varById.get(entry.variantId);
      if (!v) return null;
      const p = v.products as {
        id: string;
        slug: string;
        name: string;
        status: string;
        product_images?: Array<{
          storage_bucket: string;
          storage_path: string;
          alt_text: string;
          is_primary: boolean;
          sort_order: number;
        }>;
      };
      const avail = availMap.get(entry.variantId) ?? { inStock: false, maxOrderable: 0 };
      const sortedImages = [...(p.product_images ?? [])].sort(
        (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order,
      );
      const primaryImg = sortedImages[0];
      const unitPrice = getEffectiveVariantPrice({
        basePrice: Number(v.base_price),
        salePrice:
          v.sale_price !== null && v.sale_price !== undefined ? Number(v.sale_price) : null,
        saleStartsAt: v.sale_starts_at ? String(v.sale_starts_at) : null,
        saleEndsAt: v.sale_ends_at ? String(v.sale_ends_at) : null,
      });

      return {
        variantId: entry.variantId,
        productId: p.id,
        productSlug: p.slug,
        productName: p.name,
        variantLabel: String(v.label),
        sku: String(v.sku),
        imageUrl: primaryImg
          ? getPublicStorageUrl(
              primaryImg.storage_bucket || 'product-media',
              primaryImg.storage_path,
            )
          : '',
        imageAlt: primaryImg?.alt_text || p.name,
        unitPrice,
        mrp: v.mrp !== null && v.mrp !== undefined ? Number(v.mrp) : null,
        currency: String(v.currency ?? 'INR'),
        quantity: entry.quantity,
        maxOrderable: avail.maxOrderable,
        inStock: avail.inStock,
        isAvailable: p.status === 'active' && Boolean(v.is_active) && avail.inStock,
      };
    })
    .filter((item): item is CartLineItem => Boolean(item));
}

export async function fetchDbCartLines(customerId: string): Promise<CartLineItem[]> {
  if (!supabase) {
    return fetchStandaloneCustomerCartLines(customerId);
  }
  const client = requireSupabase();
  const { data: cartRow } = await client
    .from('carts')
    .select('id')
    .eq('customer_id', customerId)
    .maybeSingle();
  if (!cartRow?.id) return [];

  const { data: items, error } = await client
    .from('cart_items')
    .select('variant_id, quantity')
    .eq('cart_id', cartRow.id)
    .order('created_at');
  if (error) throw new Error(error.message);

  return hydrateVariantLines(
    (items ?? []).map((i) => ({ variantId: i.variant_id, quantity: i.quantity })),
  );
}

export async function mergeGuestEntriesIntoDbCart(
  customerId: string,
  guestEntries: Array<{ variantId: string; quantity: number }>,
): Promise<CartLineItem[]> {
  if (!supabase) {
    return mergeGuestEntriesIntoStandaloneCart(customerId, guestEntries);
  }
  const client = requireSupabase();
  if (guestEntries.length === 0) {
    return fetchDbCartLines(customerId);
  }
  const cartId = await ensureDbCartId(customerId);
  const { data: existing } = await client
    .from('cart_items')
    .select('variant_id, quantity')
    .eq('cart_id', cartId);

  const existingQty = new Map<string, number>();
  for (const row of existing ?? []) {
    existingQty.set(row.variant_id, row.quantity);
  }

  for (const g of guestEntries) {
    const mergedQty = Math.min(20, Math.max(1, (existingQty.get(g.variantId) ?? 0) + g.quantity));
    await client
      .from('cart_items')
      .upsert(
        { cart_id: cartId, variant_id: g.variantId, quantity: mergedQty },
        { onConflict: 'cart_id,variant_id' },
      );
  }

  return fetchDbCartLines(customerId);
}

export async function setDbCartItemQty(
  customerId: string,
  variantId: string,
  quantity: number,
): Promise<void> {
  if (!supabase) {
    setStandaloneCartItemQty(customerId, variantId, quantity);
    return;
  }
  const client = requireSupabase();
  const cartId = await ensureDbCartId(customerId);
  if (quantity < 1) {
    const { error } = await client
      .from('cart_items')
      .delete()
      .eq('cart_id', cartId)
      .eq('variant_id', variantId);
    if (error) throw new Error(error.message);
    return;
  }
  const { error } = await client
    .from('cart_items')
    .upsert(
      { cart_id: cartId, variant_id: variantId, quantity: Math.min(20, quantity) },
      { onConflict: 'cart_id,variant_id' },
    );
  if (error) throw new Error(error.message);
}

export async function clearDbCart(customerId: string): Promise<void> {
  if (!supabase) {
    clearStandaloneCart(customerId);
    return;
  }
  const client = requireSupabase();
  const { data: cartRow } = await client
    .from('carts')
    .select('id')
    .eq('customer_id', customerId)
    .maybeSingle();
  if (!cartRow?.id) return;
  const { error } = await client.from('cart_items').delete().eq('cart_id', cartRow.id);
  if (error) throw new Error(error.message);
}

export async function listCustomerWishlist(customerId: string): Promise<WishlistEntry[]> {
  if (!supabase) {
    return listStandaloneWishlist(customerId);
  }
  const client = requireSupabase();
  const { data, error } = await client
    .from('wishlists')
    .select(
      `
      id, product_id, variant_id, created_at,
      products!inner(
        id, brand_id, category_id, slug, name, short_description, description,
        ingredients_full, directions_for_use, intended_use, skin_type_notes,
        warnings, storage_instructions, is_featured, created_at,
        brands(name, slug), categories(name, slug, parent_id),
        product_variants(id, product_id, sku, label, size_or_volume, shade_or_finish, currency, base_price, mrp, sale_price, sale_starts_at, sale_ends_at, weight_grams, is_default, is_active),
        product_images(id, product_id, variant_id, storage_bucket, storage_path, alt_text, sort_order, is_primary)
      )
    `,
    )
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  if (!data || data.length === 0) return [];

  const rawProducts = data.map((row) => row.products) as unknown as Parameters<
    typeof hydrateProducts
  >[0];
  const hydrated = await hydrateProducts(rawProducts);
  const byProdId = new Map(hydrated.map((p) => [p.id, p]));

  return data
    .map((row): WishlistEntry | null => {
      const product = byProdId.get(row.product_id);
      if (!product) return null;
      return {
        id: row.id,
        productId: row.product_id,
        variantId: row.variant_id,
        createdAt: row.created_at,
        product,
      };
    })
    .filter((item): item is WishlistEntry => Boolean(item));
}

export async function addCustomerWishlistItem(
  customerId: string,
  productId: string,
  variantId?: string | null,
): Promise<void> {
  if (!supabase) {
    addStandaloneWishlistItem(customerId, productId, variantId);
    return;
  }
  const client = requireSupabase();
  const { error } = await client
    .from('wishlists')
    .upsert(
      { customer_id: customerId, product_id: productId, variant_id: variantId ?? null },
      { onConflict: 'customer_id,product_id' },
    );
  if (error) throw new Error(error.message);
}

export async function removeCustomerWishlistItem(
  customerId: string,
  productId: string,
): Promise<void> {
  if (!supabase) {
    removeStandaloneWishlistItem(customerId, productId);
    return;
  }
  const client = requireSupabase();
  const { error } = await client
    .from('wishlists')
    .delete()
    .eq('customer_id', customerId)
    .eq('product_id', productId);
  if (error) throw new Error(error.message);
}

export async function previewCustomerCheckout(params: {
  addressId?: string;
  couponCode?: string;
}): Promise<CheckoutPreview> {
  if (!supabase) {
    return previewStandaloneCheckout(params);
  }
  const client = requireSupabase();
  const { data, error } = await client.rpc('preview_storefront_checkout', {
    p_address_id: params.addressId || null,
    p_coupon_code: params.couponCode?.trim() || null,
  });
  if (error) throw new Error(error.message);
  return data as CheckoutPreview;
}

export async function placeCustomerOrder(params: {
  addressId: string;
  couponCode?: string;
  idempotencyKey: string;
}): Promise<{
  orderNumber: string;
  orderStatus: string;
  paymentStatus: string;
  fulfilmentStatus: string;
  totalAmount: number;
  currency: string;
  createdAt: string;
}> {
  if (!supabase) {
    const res = placeStandaloneCodOrder(params);
    return {
      orderNumber: res.orderNumber,
      orderStatus: 'confirmed',
      paymentStatus: 'cod_pending',
      fulfilmentStatus: 'unfulfilled',
      totalAmount: res.totalAmount,
      currency: 'INR',
      createdAt: new Date().toISOString(),
    };
  }
  const client = requireSupabase();
  const { data, error } = await client.rpc('place_storefront_order', {
    p_address_id: params.addressId,
    p_coupon_code: params.couponCode?.trim() || null,
    p_idempotency_key: params.idempotencyKey,
  });
  if (error) throw new Error(error.message);
  return data as {
    orderNumber: string;
    orderStatus: string;
    paymentStatus: string;
    fulfilmentStatus: string;
    totalAmount: number;
    currency: string;
    createdAt: string;
  };
}

export async function listCustomerOrders(): Promise<CustomerOrderSummary[]> {
  if (!supabase) {
    return listStandaloneOrders();
  }
  const client = requireSupabase();
  const { data, error } = await client.rpc('list_customer_orders');
  if (error) throw new Error(error.message);
  return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    orderNumber: String(row.order_number),
    orderStatus: row.order_status as CustomerOrderSummary['orderStatus'],
    paymentStatus: row.payment_status as CustomerOrderSummary['paymentStatus'],
    fulfilmentStatus: row.fulfilment_status as CustomerOrderSummary['fulfilmentStatus'],
    subtotalAmount: Number(row.subtotal_amount),
    discountAmount: Number(row.discount_amount),
    shippingAmount: Number(row.shipping_amount),
    taxAmount: Number(row.tax_amount),
    totalAmount: Number(row.total_amount),
    currency: String(row.currency ?? 'INR'),
    couponCode: row.coupon_code_snapshot ? String(row.coupon_code_snapshot) : null,
    createdAt: String(row.created_at),
  }));
}

export async function getCustomerOrderDetail(
  orderNumber: string,
): Promise<CustomerOrderDetail | null> {
  if (!supabase) {
    return getStandaloneOrderDetail(orderNumber);
  }
  const client = requireSupabase();
  const { data, error } = await client.rpc('get_customer_order_detail', {
    p_order_number: orderNumber.trim(),
  });
  if (error) throw new Error(error.message);
  if (!data) return null;
  return data as CustomerOrderDetail;
}
