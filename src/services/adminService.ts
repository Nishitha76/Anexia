import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { buildAppRedirectUrl } from '@/lib/appUrl';
import { computeDashboardMetrics } from '@/lib/adminRules';
import type {
  AdminNotificationRecord,
  AdminPermissionCatalogItem,
  AdminProfileWithRoles,
  AdminRoleSummary,
  AuditLogRecord,
  BrandRecord,
  CategoryRecord,
  ContentPostRecord,
  CouponRecord,
  CustomerProfileRecord,
  DashboardMetrics,
  HomepageBannerRecord,
  InventoryLocationRecord,
  InventoryMovementRecord,
  InventoryMovementType,
  InventoryStockRecord,
  InvoiceSettingsRecord,
  OrderRecord,
  OrderStatus,
  PaymentGatewaySettingsRecord,
  PaymentRefundRecord,
  PaymentTransactionRecord,
  PaymentWebhookEventRecord,
  ProductImageRecord,
  ProductRecord,
  ProductStatus,
  ProductSupplierLink,
  ProductVariantRecord,
  ReturnRequestRecord,
  ReturnStatus,
  ProductReviewRecord,
  ShipmentRecord,
  ShippingPincodeRuleRecord,
  ShippingRuleRecord,
  ShippingZoneRecord,
  StoreSettingsRecord,
  SupplierRecord,
  SupportEnquiryRecord,
  TaxComponentRecord,
  TaxProfileRecord,
  TaxRateRecord,
} from '@/types/admin';

function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase client is unconfigured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env and run database_setup.sql.',
    );
  }
  return supabase;
}

async function appendAuditLog(params: {
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const client = requireSupabase();
  const { data: userRes } = await client.auth.getUser();
  if (!userRes.user) return;
  await client.from('audit_logs').insert({
    actor_user_id: userRes.user.id,
    actor_email: params.actorEmail,
    action: params.action,
    entity_type: params.entityType,
    entity_id: params.entityId,
    summary: params.summary,
    metadata: params.metadata ?? {},
  });
}

// ============================================================================
// STORAGE HELPERS
// ============================================================================
export async function uploadAdminMedia(params: {
  bucket: 'product-media' | 'brand-assets' | 'content-media';
  folder: string;
  file: File;
}): Promise<string> {
  const client = requireSupabase();
  const safeName = params.file.name.replace(/[^a-zA-Z0-9._-]/g, '-');
  const objectPath = `${params.folder}/${Date.now()}-${safeName}`;
  const { error } = await client.storage.from(params.bucket).upload(objectPath, params.file, {
    cacheControl: '3600',
    upsert: false,
  });
  if (error) throw new Error(error.message);
  return objectPath;
}

export function getPublicStorageUrl(bucket: string, storagePath: string): string {
  if (!storagePath) return '';
  if (/^(https?:|data:)/i.test(storagePath)) return storagePath;
  if (bucket === 'local' || storagePath.startsWith('images/') || storagePath.startsWith('/images/')) {
    const base = import.meta.env.BASE_URL || '/';
    const normalizedBase = base.endsWith('/') ? base : `${base}/`;
    return `${normalizedBase}${storagePath.replace(/^\/+/, '')}`;
  }
  if (storagePath.startsWith('/')) return storagePath;
  if (!supabase) return '';
  const { data } = supabase.storage.from(bucket).getPublicUrl(storagePath);
  return data.publicUrl;
}

export async function removeAdminMedia(bucket: string, storagePath: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.storage.from(bucket).remove([storagePath]);
  if (error) throw new Error(error.message);
}

// ============================================================================
// BRANDS & CATEGORIES
// ============================================================================
export async function listBrands(): Promise<BrandRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client.from('brands').select('*').order('name');
  if (error) throw new Error(error.message);
  return (data ?? []).map((b) => ({
    id: b.id,
    slug: b.slug,
    name: b.name,
    description: b.description,
    logoStoragePath: b.logo_storage_path,
    isStoreBrand: b.is_store_brand,
    isActive: b.is_active,
  }));
}

export async function createBrand(
  input: { name: string; slug: string; description: string; isActive: boolean },
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('brands')
    .insert({
      name: input.name,
      slug: input.slug,
      description: input.description,
      is_active: input.isActive,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'brand.create',
    entityType: 'brand',
    entityId: data.id,
    summary: `Created brand ${input.name}`,
  });
}

export async function toggleBrandActive(
  brandId: string,
  isActive: boolean,
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('brands').update({ is_active: isActive }).eq('id', brandId);
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'brand.toggle',
    entityType: 'brand',
    entityId: brandId,
    summary: `Set brand ${brandId} active=${isActive}`,
  });
}

export async function listCategories(): Promise<CategoryRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('categories')
    .select('*')
    .order('sort_order')
    .order('name');
  if (error) throw new Error(error.message);
  return (data ?? []).map((c) => ({
    id: c.id,
    parentId: c.parent_id,
    slug: c.slug,
    name: c.name,
    description: c.description,
    imageStoragePath: c.image_storage_path,
    sortOrder: c.sort_order,
    isActive: c.is_active,
  }));
}

export async function createCategory(
  input: {
    name: string;
    slug: string;
    parentId: string;
    description: string;
    sortOrder: number;
    isActive: boolean;
  },
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('categories')
    .insert({
      name: input.name,
      slug: input.slug,
      parent_id: input.parentId || null,
      description: input.description,
      sort_order: input.sortOrder,
      is_active: input.isActive,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'category.create',
    entityType: 'category',
    entityId: data.id,
    summary: `Created category ${input.name}`,
  });
}

export async function updateCategory(
  categoryId: string,
  input: {
    name: string;
    slug: string;
    parentId: string;
    description: string;
    sortOrder: number;
    isActive: boolean;
  },
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('categories')
    .update({
      name: input.name,
      slug: input.slug,
      parent_id: input.parentId || null,
      description: input.description,
      sort_order: input.sortOrder,
      is_active: input.isActive,
    })
    .eq('id', categoryId);
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'category.update',
    entityType: 'category',
    entityId: categoryId,
    summary: `Updated category ${input.name}`,
  });
}

export async function toggleCategoryActive(
  categoryId: string,
  isActive: boolean,
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('categories')
    .update({ is_active: isActive })
    .eq('id', categoryId);
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'category.toggle',
    entityType: 'category',
    entityId: categoryId,
    summary: `Set category ${categoryId} active=${isActive}`,
  });
}

// ============================================================================
// PRODUCTS, VARIANTS & IMAGES
// ============================================================================
export async function listProducts(): Promise<ProductRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('products')
    .select('*, brands(name), categories(name), product_variants(*), product_images(*)')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => ({
    id: row.id,
    brandId: row.brand_id,
    brandName: (row.brands as { name?: string } | null)?.name ?? '',
    categoryId: row.category_id,
    categoryName: (row.categories as { name?: string } | null)?.name ?? '',
    taxProfileId: row.tax_profile_id,
    slug: row.slug,
    name: row.name,
    shortDescription: row.short_description,
    description: row.description,
    status: row.status as ProductStatus,
    ingredientsFull: row.ingredients_full,
    directionsForUse: row.directions_for_use,
    intendedUse: row.intended_use,
    skinTypeNotes: row.skin_type_notes,
    warnings: row.warnings,
    storageInstructions: row.storage_instructions,
    isFeatured: row.is_featured,
    createdAt: row.created_at,
    variants: ((row.product_variants ?? []) as Record<string, unknown>[]).map(
      (v): ProductVariantRecord => ({
        id: String(v.id),
        productId: String(v.product_id),
        sku: String(v.sku),
        barcode: v.barcode ? String(v.barcode) : null,
        label: String(v.label),
        sizeOrVolume: String(v.size_or_volume ?? ''),
        shadeOrFinish: String(v.shade_or_finish ?? ''),
        currency: String(v.currency ?? 'INR'),
        basePrice: Number(v.base_price),
        mrp: v.mrp !== null && v.mrp !== undefined ? Number(v.mrp) : null,
        salePrice:
          v.sale_price !== null && v.sale_price !== undefined ? Number(v.sale_price) : null,
        saleStartsAt: v.sale_starts_at ? String(v.sale_starts_at) : null,
        saleEndsAt: v.sale_ends_at ? String(v.sale_ends_at) : null,
        weightGrams: Number(v.weight_grams ?? 0),
        isDefault: Boolean(v.is_default),
        isActive: Boolean(v.is_active),
      }),
    ),
    images: ((row.product_images ?? []) as Record<string, unknown>[])
      .map((img): ProductImageRecord => ({
        id: String(img.id),
        productId: String(img.product_id),
        variantId: img.variant_id ? String(img.variant_id) : null,
        storageBucket: String(img.storage_bucket ?? 'product-media'),
        storagePath: String(img.storage_path),
        altText: String(img.alt_text ?? ''),
        sortOrder: Number(img.sort_order ?? 0),
        isPrimary: Boolean(img.is_primary),
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder),
  }));
}

export async function createProductWithDefaultVariant(
  input: {
    name: string;
    slug: string;
    brandId: string;
    categoryId: string;
    taxProfileId?: string;
    status: ProductStatus;
    shortDescription: string;
    description: string;
    ingredientsFull: string;
    directionsForUse: string;
    intendedUse: string;
    skinTypeNotes: string;
    warnings: string;
    storageInstructions: string;
    isFeatured: boolean;
    defaultSku: string;
    defaultVariantLabel: string;
    defaultBasePrice: number;
    defaultMrp?: number;
    defaultWeightGrams: number;
  },
  actorEmail: string,
): Promise<string> {
  const client = requireSupabase();
  const { data: prod, error: prodErr } = await client
    .from('products')
    .insert({
      name: input.name,
      slug: input.slug,
      brand_id: input.brandId,
      category_id: input.categoryId,
      tax_profile_id: input.taxProfileId || null,
      status: input.status,
      short_description: input.shortDescription,
      description: input.description,
      ingredients_full: input.ingredientsFull,
      directions_for_use: input.directionsForUse,
      intended_use: input.intendedUse,
      skin_type_notes: input.skinTypeNotes,
      warnings: input.warnings,
      storage_instructions: input.storageInstructions,
      is_featured: input.isFeatured,
    })
    .select('id')
    .single();
  if (prodErr || !prod) throw new Error(prodErr?.message || 'Failed to create product');

  const { error: varErr } = await client.from('product_variants').insert({
    product_id: prod.id,
    sku: input.defaultSku,
    label: input.defaultVariantLabel,
    base_price: input.defaultBasePrice,
    mrp: input.defaultMrp ?? null,
    weight_grams: input.defaultWeightGrams,
    is_default: true,
    is_active: true,
  });
  if (varErr) {
    await client.from('products').delete().eq('id', prod.id);
    throw new Error(varErr.message);
  }

  await appendAuditLog({
    actorEmail,
    action: 'product.create',
    entityType: 'product',
    entityId: prod.id,
    summary: `Created product ${input.name} (${input.defaultSku})`,
  });

  return prod.id;
}

export async function updateProduct(
  productId: string,
  input: {
    name: string;
    slug: string;
    brandId: string;
    categoryId: string;
    taxProfileId?: string;
    status: ProductStatus;
    shortDescription: string;
    description: string;
    ingredientsFull: string;
    directionsForUse: string;
    intendedUse: string;
    skinTypeNotes: string;
    warnings: string;
    storageInstructions: string;
    isFeatured: boolean;
  },
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('products')
    .update({
      name: input.name,
      slug: input.slug,
      brand_id: input.brandId,
      category_id: input.categoryId,
      tax_profile_id: input.taxProfileId || null,
      status: input.status,
      short_description: input.shortDescription,
      description: input.description,
      ingredients_full: input.ingredientsFull,
      directions_for_use: input.directionsForUse,
      intended_use: input.intendedUse,
      skin_type_notes: input.skinTypeNotes,
      warnings: input.warnings,
      storage_instructions: input.storageInstructions,
      is_featured: input.isFeatured,
    })
    .eq('id', productId);
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'product.update',
    entityType: 'product',
    entityId: productId,
    summary: `Updated product ${input.name}`,
  });
}

export async function createProductVariant(
  productId: string,
  input: {
    sku: string;
    label: string;
    sizeOrVolume: string;
    shadeOrFinish: string;
    basePrice: number;
    mrp?: number;
    weightGrams: number;
    isActive: boolean;
  },
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('product_variants')
    .insert({
      product_id: productId,
      sku: input.sku,
      label: input.label,
      size_or_volume: input.sizeOrVolume,
      shade_or_finish: input.shadeOrFinish,
      base_price: input.basePrice,
      mrp: input.mrp ?? null,
      weight_grams: input.weightGrams,
      is_default: false,
      is_active: input.isActive,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'product_variant.create',
    entityType: 'product_variant',
    entityId: data.id,
    summary: `Added variant ${input.sku} (${input.label})`,
  });
}

export async function toggleProductVariantActive(
  variantId: string,
  isActive: boolean,
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('product_variants')
    .update({ is_active: isActive })
    .eq('id', variantId);
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'product_variant.toggle',
    entityType: 'product_variant',
    entityId: variantId,
    summary: `Set variant ${variantId} active=${isActive}`,
  });
}

export async function updateProductStatus(
  productId: string,
  status: ProductStatus,
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('products').update({ status }).eq('id', productId);
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'product.status',
    entityType: 'product',
    entityId: productId,
    summary: `Updated product ${productId} status to ${status}`,
  });
}

export async function addProductImageRecord(
  params: {
    productId: string;
    storagePath: string;
    altText: string;
    isPrimary: boolean;
    sortOrder: number;
  },
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  if (params.isPrimary) {
    await client
      .from('product_images')
      .update({ is_primary: false })
      .eq('product_id', params.productId);
  }
  const { error } = await client.from('product_images').insert({
    product_id: params.productId,
    storage_bucket: 'product-media',
    storage_path: params.storagePath,
    alt_text: params.altText,
    is_primary: params.isPrimary,
    sort_order: params.sortOrder,
  });
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'product.image_add',
    entityType: 'product',
    entityId: params.productId,
    summary: `Attached image ${params.storagePath}`,
  });
}

export async function deleteProductImageRecord(
  image: ProductImageRecord,
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('product_images').delete().eq('id', image.id);
  if (error) throw new Error(error.message);
  await removeAdminMedia(image.storageBucket, image.storagePath);
  await appendAuditLog({
    actorEmail,
    action: 'product.image_delete',
    entityType: 'product',
    entityId: image.productId,
    summary: `Removed image ${image.storagePath}`,
  });
}

// ============================================================================
// SUPPLIERS & INVENTORY
// ============================================================================
export async function listSuppliers(): Promise<SupplierRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client.from('suppliers').select('*').order('business_name');
  if (error) throw new Error(error.message);
  return (data ?? []).map((s) => ({
    id: s.id,
    businessName: s.business_name,
    contactName: s.contact_name,
    phone: s.phone,
    email: s.email,
    address: s.address,
    taxIdentifier: s.tax_identifier,
    notes: s.notes,
    isActive: s.is_active,
  }));
}

export async function createSupplier(
  input: Omit<SupplierRecord, 'id'>,
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('suppliers')
    .insert({
      business_name: input.businessName,
      contact_name: input.contactName,
      phone: input.phone,
      email: input.email,
      address: input.address,
      tax_identifier: input.taxIdentifier,
      notes: input.notes,
      is_active: input.isActive,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'supplier.create',
    entityType: 'supplier',
    entityId: data.id,
    summary: `Added supplier ${input.businessName}`,
  });
}

export async function listProductSupplierLinks(): Promise<ProductSupplierLink[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('product_suppliers')
    .select('*, products(name), suppliers(business_name)');
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    id: row.id,
    productId: row.product_id,
    productName: (row.products as { name?: string } | null)?.name ?? '',
    supplierId: row.supplier_id,
    supplierName: (row.suppliers as { business_name?: string } | null)?.business_name ?? '',
    supplierSku: row.supplier_sku,
    lastUnitCost: row.last_unit_cost !== null ? Number(row.last_unit_cost) : null,
    currency: row.currency,
    isPrimary: row.is_primary,
  }));
}

export async function linkProductSupplier(
  input: {
    productId: string;
    supplierId: string;
    supplierSku: string;
    lastUnitCost?: number;
    isPrimary: boolean;
  },
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('product_suppliers').upsert(
    {
      product_id: input.productId,
      supplier_id: input.supplierId,
      supplier_sku: input.supplierSku,
      last_unit_cost: input.lastUnitCost ?? null,
      is_primary: input.isPrimary,
    },
    { onConflict: 'product_id,supplier_id' },
  );
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'product_supplier.link',
    entityType: 'product',
    entityId: input.productId,
    summary: `Linked supplier ${input.supplierId} to product ${input.productId}`,
  });
}

export async function listInventoryLocations(): Promise<InventoryLocationRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client.from('inventory_locations').select('*').order('name');
  if (error) throw new Error(error.message);
  return (data ?? []).map((l) => ({
    id: l.id,
    code: l.code,
    name: l.name,
    isDefault: l.is_default,
    isActive: l.is_active,
  }));
}

export async function listInventoryStock(): Promise<InventoryStockRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('inventory_stock')
    .select('*, product_variants(sku, label, products(name)), inventory_locations(name)');
  if (error) throw new Error(error.message);
  return (data ?? []).map((s) => {
    const pv = s.product_variants as {
      sku?: string;
      label?: string;
      products?: { name?: string } | null;
    } | null;
    const loc = s.inventory_locations as { name?: string } | null;
    return {
      id: s.id,
      variantId: s.variant_id,
      sku: pv?.sku ?? '',
      variantLabel: pv?.label ?? '',
      productName: pv?.products?.name ?? '',
      locationId: s.location_id,
      locationName: loc?.name ?? '',
      quantityOnHand: s.quantity_on_hand,
      quantityReserved: s.quantity_reserved,
      lowStockThreshold: s.low_stock_threshold,
    };
  });
}

export async function listInventoryMovements(): Promise<InventoryMovementRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('inventory_movements')
    .select('*, product_variants(sku, products(name)), inventory_locations(name)')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []).map((m) => {
    const pv = m.product_variants as { sku?: string; products?: { name?: string } | null } | null;
    const loc = m.inventory_locations as { name?: string } | null;
    return {
      id: m.id,
      variantId: m.variant_id,
      sku: pv?.sku ?? '',
      productName: pv?.products?.name ?? '',
      locationName: loc?.name ?? '',
      movementType: m.movement_type as InventoryMovementType,
      quantityDelta: m.quantity_delta,
      balanceBefore: m.balance_before,
      balanceAfter: m.balance_after,
      unitCostSnapshot: m.unit_cost_snapshot !== null ? Number(m.unit_cost_snapshot) : null,
      notes: m.notes,
      createdAt: m.created_at,
    };
  });
}

export async function adjustInventoryStock(params: {
  variantId: string;
  locationId: string;
  quantityDelta: number;
  movementType: InventoryMovementType;
  supplierId?: string;
  unitCost?: number;
  notes: string;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('adjust_inventory_stock', {
    p_variant_id: params.variantId,
    p_location_id: params.locationId,
    p_quantity_delta: params.quantityDelta,
    p_movement_type: params.movementType,
    p_supplier_id: params.supplierId || null,
    p_unit_cost: params.unitCost ?? null,
    p_notes: params.notes,
  });
  if (error) throw new Error(error.message);
}

// ============================================================================
// ORDERS, CUSTOMERS, COUPONS, RETURNS
// ============================================================================
export async function listOrders(): Promise<OrderRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('orders')
    .select('*, order_items(*)')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);

  return (data ?? []).map((o) => ({
    id: o.id,
    orderNumber: o.order_number,
    customerId: o.customer_id,
    customerNameSnapshot: o.customer_name_snapshot,
    customerEmailSnapshot: o.customer_email_snapshot,
    customerPhoneSnapshot: o.customer_phone_snapshot,
    currency: o.currency,
    orderStatus: o.order_status,
    paymentStatus: o.payment_status,
    fulfilmentStatus: o.fulfilment_status,
    subtotalAmount: Number(o.subtotal_amount),
    discountAmount: Number(o.discount_amount),
    shippingAmount: Number(o.shipping_amount),
    taxAmount: Number(o.tax_amount),
    totalAmount: Number(o.total_amount),
    couponCodeSnapshot: o.coupon_code_snapshot,
    invoiceNumber: o.invoice_number,
    paymentMethod: o.payment_method ?? 'razorpay',
    gstSupplyType: o.gst_supply_type ?? 'none',
    razorpayOrderId: o.razorpay_order_id ?? null,
    razorpayPaymentId: o.razorpay_payment_id ?? null,
    paidAt: o.paid_at ?? null,
    totalPaise: Number(o.total_paise ?? Math.round(Number(o.total_amount) * 100)),
    adminNotes: o.admin_notes,
    createdAt: o.created_at,
    items: ((o.order_items ?? []) as Record<string, unknown>[]).map((it) => ({
      id: String(it.id),
      productNameSnapshot: String(it.product_name_snapshot),
      variantLabelSnapshot: String(it.variant_label_snapshot),
      skuSnapshot: String(it.sku_snapshot),
      quantity: Number(it.quantity),
      unitPriceSnapshot: Number(it.unit_price_snapshot),
      mrpSnapshot: it.mrp_snapshot !== null ? Number(it.mrp_snapshot) : null,
      discountAmount: Number(it.discount_amount ?? 0),
      taxAmount: Number(it.tax_amount ?? 0),
      lineTotal: Number(it.line_total),
    })),
  }));
}

export async function transitionOrderStatus(params: {
  orderId: string;
  nextStatus: OrderStatus;
  note?: string;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('transition_order_status', {
    p_order_id: params.orderId,
    p_next_status: params.nextStatus,
    p_note: params.note ?? '',
  });
  if (error) throw new Error(error.message);
}

export async function listCustomers(): Promise<CustomerProfileRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('customer_profiles')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((c) => ({
    id: c.id,
    email: c.email,
    fullName: c.full_name,
    phone: c.phone,
    isGuestOnly: c.is_guest_only,
    isArchived: c.is_archived,
    createdAt: c.created_at,
  }));
}

export async function listCoupons(): Promise<CouponRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('coupons')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((c) => ({
    id: c.id,
    code: c.code,
    title: c.title,
    description: c.description,
    discountType: c.discount_type,
    discountValue: Number(c.discount_value),
    currency: c.currency,
    minOrderAmount: Number(c.min_order_amount),
    maxDiscountAmount: c.max_discount_amount !== null ? Number(c.max_discount_amount) : null,
    usageLimit: c.usage_limit,
    perCustomerLimit: c.per_customer_limit,
    usedCount: c.used_count,
    firstOrderOnly: c.first_order_only,
    isStackable: c.is_stackable,
    startsAt: c.starts_at,
    endsAt: c.ends_at,
    isActive: c.is_active,
  }));
}

export async function createCoupon(
  input: {
    code: string;
    title: string;
    description: string;
    discountType: 'fixed' | 'percentage';
    discountValue: number;
    minOrderAmount: number;
    maxDiscountAmount?: number;
    usageLimit?: number;
    firstOrderOnly: boolean;
    isActive: boolean;
  },
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('coupons')
    .insert({
      code: input.code,
      title: input.title,
      description: input.description,
      discount_type: input.discountType,
      discount_value: input.discountValue,
      min_order_amount: input.minOrderAmount,
      max_discount_amount: input.maxDiscountAmount ?? null,
      usage_limit: input.usageLimit ?? null,
      first_order_only: input.firstOrderOnly,
      is_active: input.isActive,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'coupon.create',
    entityType: 'coupon',
    entityId: data.id,
    summary: `Created coupon ${input.code}`,
  });
}

export async function toggleCouponActive(
  couponId: string,
  isActive: boolean,
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('coupons').update({ is_active: isActive }).eq('id', couponId);
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'coupon.toggle',
    entityType: 'coupon',
    entityId: couponId,
    summary: `Set coupon ${couponId} active=${isActive}`,
  });
}

export async function listReturns(): Promise<ReturnRequestRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('return_requests')
    .select('*, orders(order_number, customer_name_snapshot)')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => {
    const ord = r.orders as { order_number?: string; customer_name_snapshot?: string } | null;
    return {
      id: r.id,
      orderId: r.order_id,
      orderNumber: ord?.order_number ?? r.order_id,
      customerName: ord?.customer_name_snapshot ?? '',
      reason: r.reason,
      status: r.status as ReturnStatus,
      requestedRefundAmount: Number(r.requested_refund_amount),
      approvedRefundAmount:
        r.approved_refund_amount !== null ? Number(r.approved_refund_amount) : null,
      externalRefundStatus: r.external_refund_status,
      razorpayRefundId: r.razorpay_refund_id ?? null,
      refundedAt: r.refunded_at ?? null,
      adminDecisionNote: r.admin_decision_note,
      createdAt: r.created_at,
    };
  });
}

export async function updateReturnStatus(
  params: { returnId: string; status: ReturnStatus; adminDecisionNote: string },
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { data: userRes } = await client.auth.getUser();
  const { error } = await client
    .from('return_requests')
    .update({
      status: params.status,
      admin_decision_note: params.adminDecisionNote,
      decided_by: userRes.user?.id ?? null,
      decided_at: new Date().toISOString(),
    })
    .eq('id', params.returnId);
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'return.update',
    entityType: 'return_request',
    entityId: params.returnId,
    summary: `Updated return ${params.returnId} to ${params.status}`,
  });
}

// ============================================================================
// TAX / GST & INVOICE SETTINGS
// ============================================================================
export async function listTaxData(): Promise<{
  profiles: TaxProfileRecord[];
  components: TaxComponentRecord[];
  rates: TaxRateRecord[];
  invoiceSettings: InvoiceSettingsRecord;
}> {
  const client = requireSupabase();
  const [profRes, compRes, rateRes, invRes] = await Promise.all([
    client.from('tax_profiles').select('*').order('name'),
    client.from('tax_components').select('*').order('code'),
    client
      .from('tax_rates')
      .select('*, tax_profiles(name), tax_components(code)')
      .order('effective_from', { ascending: false }),
    client.from('invoice_settings').select('*').eq('id', 1).single(),
  ]);

  if (profRes.error) throw new Error(profRes.error.message);
  if (compRes.error) throw new Error(compRes.error.message);
  if (rateRes.error) throw new Error(rateRes.error.message);
  if (invRes.error) throw new Error(invRes.error.message);

  return {
    profiles: (profRes.data ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      hsnSacCode: p.hsn_sac_code,
      description: p.description,
      isActive: p.is_active,
    })),
    components: (compRes.data ?? []).map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      description: c.description,
      isActive: c.is_active,
    })),
    rates: (rateRes.data ?? []).map((r) => ({
      id: r.id,
      taxProfileId: r.tax_profile_id,
      taxProfileName: (r.tax_profiles as { name?: string } | null)?.name ?? '',
      taxComponentId: r.tax_component_id,
      componentCode: (r.tax_components as { code?: string } | null)?.code ?? '',
      ratePercent: Number(r.rate_percent),
      effectiveFrom: r.effective_from,
      effectiveTo: r.effective_to,
      isActive: r.is_active,
    })),
    invoiceSettings: {
      gstRegistrationStatus: ([
        'pending_verification',
        'unregistered',
        'registered_regular',
        'registered_composition',
      ].includes(invRes.data.gst_registration_status)
        ? invRes.data.gst_registration_status
        : 'pending_verification') as InvoiceSettingsRecord['gstRegistrationStatus'],
      gstin: invRes.data.gstin,
      legalEntityName: invRes.data.legal_entity_name,
      registeredState: invRes.data.registered_state,
      registeredAddress: invRes.data.registered_address ?? '',
      taxPricingMode: invRes.data.tax_pricing_mode === 'inclusive' ? 'inclusive' : 'exclusive',
      shippingTaxable: Boolean(invRes.data.shipping_taxable ?? false),
      shippingGstRate: Number(invRes.data.shipping_gst_rate ?? 0),
      invoiceTrigger:
        invRes.data.invoice_trigger === 'order_confirmed' ? 'order_confirmed' : 'payment_captured',
      invoicePrefix: invRes.data.invoice_prefix,
      nextSequenceNumber: invRes.data.next_sequence_number,
      footerNote: invRes.data.footer_note,
    },
  };
}

export async function createTaxProfile(
  input: { name: string; hsnSacCode: string; description: string },
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('tax_profiles')
    .insert({ name: input.name, hsn_sac_code: input.hsnSacCode, description: input.description })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'tax_profile.create',
    entityType: 'tax_profile',
    entityId: data.id,
    summary: `Created tax profile ${input.name}`,
  });
}

export async function createTaxRate(
  input: {
    taxProfileId: string;
    taxComponentId: string;
    ratePercent: number;
    effectiveFrom: string;
  },
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('tax_rates')
    .insert({
      tax_profile_id: input.taxProfileId,
      tax_component_id: input.taxComponentId,
      rate_percent: input.ratePercent,
      effective_from: input.effectiveFrom,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'tax_rate.create',
    entityType: 'tax_rate',
    entityId: data.id,
    summary: `Configured tax rate ${input.ratePercent}% effective ${input.effectiveFrom}`,
  });
}

export async function saveInvoiceSettings(
  input: InvoiceSettingsRecord,
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('invoice_settings')
    .update({
      gst_registration_status: input.gstRegistrationStatus,
      gstin: input.gstin,
      legal_entity_name: input.legalEntityName,
      registered_state: input.registeredState,
      registered_address: input.registeredAddress,
      tax_pricing_mode: input.taxPricingMode,
      shipping_taxable: input.shippingTaxable,
      shipping_gst_rate: input.shippingGstRate,
      invoice_trigger: input.invoiceTrigger,
      invoice_prefix: input.invoicePrefix,
      next_sequence_number: input.nextSequenceNumber,
      footer_note: input.footerNote,
    })
    .eq('id', 1);
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'invoice_settings.update',
    entityType: 'invoice_settings',
    entityId: '1',
    summary: 'Updated invoice & GST settings',
  });
}

// ============================================================================
// SHIPPING ZONES, RULES & MANUAL SHIPMENTS
// ============================================================================
export async function listShippingData(): Promise<{
  zones: ShippingZoneRecord[];
  rules: ShippingRuleRecord[];
  shipments: ShipmentRecord[];
}> {
  const client = requireSupabase();
  const [zoneRes, ruleRes, shipRes] = await Promise.all([
    client.from('shipping_zones').select('*').order('name'),
    client.from('shipping_rules').select('*, shipping_zones(name)').order('name'),
    client
      .from('shipments')
      .select('*, orders(order_number)')
      .order('updated_at', { ascending: false }),
  ]);
  if (zoneRes.error) throw new Error(zoneRes.error.message);
  if (ruleRes.error) throw new Error(ruleRes.error.message);
  if (shipRes.error) throw new Error(shipRes.error.message);

  return {
    zones: (zoneRes.data ?? []).map((z) => ({
      id: z.id,
      name: z.name,
      countryCode: z.country_code,
      states: z.states ?? [],
      isActive: z.is_active,
    })),
    rules: (ruleRes.data ?? []).map((r) => ({
      id: r.id,
      zoneId: r.zone_id,
      zoneName: (r.shipping_zones as { name?: string } | null)?.name ?? '',
      name: r.name,
      currency: r.currency,
      flatRate: Number(r.flat_rate),
      freeShippingThreshold:
        r.free_shipping_threshold !== null ? Number(r.free_shipping_threshold) : null,
      handlingNote: r.handling_note,
      isActive: r.is_active,
    })),
    shipments: (shipRes.data ?? []).map((s) => ({
      id: s.id,
      orderId: s.order_id,
      orderNumber: (s.orders as { order_number?: string } | null)?.order_number ?? s.order_id,
      carrierName: s.carrier_name,
      trackingNumber: s.tracking_number,
      trackingUrl: s.tracking_url,
      status: s.status,
      notes: s.notes,
      updatedAt: s.updated_at,
    })),
  };
}

export async function createShippingZoneAndRule(
  input: {
    zoneName: string;
    ruleName: string;
    flatRate: number;
    freeShippingThreshold?: number;
    handlingNote: string;
  },
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { data: zone, error: zoneErr } = await client
    .from('shipping_zones')
    .upsert({ name: input.zoneName, country_code: 'IN' }, { onConflict: 'name' })
    .select('id')
    .single();
  if (zoneErr || !zone) throw new Error(zoneErr?.message || 'Failed to save shipping zone');

  const { error: ruleErr } = await client.from('shipping_rules').insert({
    zone_id: zone.id,
    name: input.ruleName,
    flat_rate: input.flatRate,
    free_shipping_threshold: input.freeShippingThreshold ?? null,
    handling_note: input.handlingNote,
  });
  if (ruleErr) throw new Error(ruleErr.message);
  await appendAuditLog({
    actorEmail,
    action: 'shipping_rule.create',
    entityType: 'shipping_zone',
    entityId: zone.id,
    summary: `Added shipping rule ${input.ruleName} in zone ${input.zoneName}`,
  });
}

// ============================================================================
// CONTENT, REVIEWS, SUPPORT, STAFF RBAC, NOTIFICATIONS, AUDIT, STORE SETTINGS
// ============================================================================
export async function listBanners(): Promise<HomepageBannerRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client.from('homepage_banners').select('*').order('sort_order');
  if (error) throw new Error(error.message);
  return (data ?? []).map((b) => ({
    id: b.id,
    slot: b.slot,
    title: b.title,
    subtitle: b.subtitle,
    ctaLabel: b.cta_label,
    ctaUrl: b.cta_url,
    imageStoragePath: b.image_storage_path,
    imageAlt: b.image_alt,
    sortOrder: b.sort_order,
    isActive: b.is_active,
  }));
}

export async function createBanner(
  input: Omit<HomepageBannerRecord, 'id'>,
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('homepage_banners')
    .insert({
      slot: input.slot,
      title: input.title,
      subtitle: input.subtitle,
      cta_label: input.ctaLabel,
      cta_url: input.ctaUrl,
      image_storage_path: input.imageStoragePath,
      image_alt: input.imageAlt,
      sort_order: input.sortOrder,
      is_active: input.isActive,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'banner.create',
    entityType: 'homepage_banner',
    entityId: data.id,
    summary: `Added banner "${input.title}"`,
  });
}

export async function deleteBanner(bannerId: string, actorEmail: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('homepage_banners').delete().eq('id', bannerId);
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'banner.delete',
    entityType: 'homepage_banner',
    entityId: bannerId,
    summary: `Removed banner ${bannerId}`,
  });
}

export async function listContentPosts(): Promise<ContentPostRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('content_posts')
    .select('*')
    .order('updated_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((p) => ({
    id: p.id,
    slug: p.slug,
    title: p.title,
    excerpt: p.excerpt,
    bodyMarkdown: p.body_markdown,
    categoryLabel: p.category_label,
    authorName: p.author_name,
    status: p.status,
    publishedAt: p.published_at,
    updatedAt: p.updated_at,
  }));
}

export async function createContentPost(
  input: {
    title: string;
    slug: string;
    categoryLabel: string;
    excerpt: string;
    bodyMarkdown: string;
    status: 'draft' | 'published' | 'archived';
  },
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('content_posts')
    .insert({
      title: input.title,
      slug: input.slug,
      category_label: input.categoryLabel,
      excerpt: input.excerpt,
      body_markdown: input.bodyMarkdown,
      status: input.status,
      published_at: input.status === 'published' ? new Date().toISOString() : null,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'content_post.create',
    entityType: 'content_post',
    entityId: data.id,
    summary: `Created content post "${input.title}"`,
  });
}

export async function updateContentStatus(
  postId: string,
  status: 'draft' | 'published' | 'archived',
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('content_posts')
    .update({ status, published_at: status === 'published' ? new Date().toISOString() : null })
    .eq('id', postId);
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'content_post.status',
    entityType: 'content_post',
    entityId: postId,
    summary: `Updated content post ${postId} to ${status}`,
  });
}

export async function listReviews(): Promise<ProductReviewRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('product_reviews')
    .select('*, products(name)')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    id: r.id,
    productId: r.product_id,
    productName: (r.products as { name?: string } | null)?.name ?? '',
    authorName: r.author_name,
    rating: r.rating,
    title: r.title,
    body: r.body,
    isVerifiedPurchase: r.is_verified_purchase,
    moderationStatus: r.moderation_status,
    createdAt: r.created_at,
  }));
}

export async function moderateReview(
  reviewId: string,
  moderationStatus: 'pending' | 'approved' | 'rejected',
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { data: userRes } = await client.auth.getUser();
  const { error } = await client
    .from('product_reviews')
    .update({
      moderation_status: moderationStatus,
      moderated_by: userRes.user?.id ?? null,
      moderated_at: new Date().toISOString(),
    })
    .eq('id', reviewId);
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'review.moderate',
    entityType: 'product_review',
    entityId: reviewId,
    summary: `Marked review ${reviewId} as ${moderationStatus}`,
  });
}

export async function listSupportEnquiries(): Promise<SupportEnquiryRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('support_enquiries')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((e) => ({
    id: e.id,
    customerName: e.customer_name,
    customerEmail: e.customer_email,
    customerPhone: e.customer_phone,
    subject: e.subject,
    message: e.message,
    status: e.status,
    internalNote: e.internal_note,
    createdAt: e.created_at,
  }));
}

export async function updateSupportEnquiry(
  params: { enquiryId: string; status: SupportEnquiryRecord['status']; internalNote: string },
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('support_enquiries')
    .update({ status: params.status, internal_note: params.internalNote })
    .eq('id', params.enquiryId);
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'support.update',
    entityType: 'support_enquiry',
    entityId: params.enquiryId,
    summary: `Updated support enquiry ${params.enquiryId} to ${params.status}`,
  });
}

export async function listStaffAndRoles(): Promise<{
  admins: AdminProfileWithRoles[];
  roles: AdminRoleSummary[];
  permissionsCatalog: AdminPermissionCatalogItem[];
  phase3SchemaReady: boolean;
}> {
  const client = requireSupabase();
  const [profRes, roleRes, permRes, staffRes, overrideRes] = await Promise.all([
    client
      .from('admin_profiles')
      .select('*, admin_user_roles(role_id, admin_roles(key, name))')
      .order('created_at'),
    client.from('admin_roles').select('*, admin_role_permissions(permission_key)').order('key'),
    client
      .from('admin_permissions')
      .select('key, module, description')
      .order('module')
      .order('key'),
    client.from('staff_profiles').select('*'),
    client.from('user_permission_overrides').select('user_id, permission_key, effect, reason'),
  ]);
  if (profRes.error) throw new Error(profRes.error.message);
  if (roleRes.error) throw new Error(roleRes.error.message);

  const phase3SchemaReady = !staffRes.error && !overrideRes.error;
  const staffMap = new Map<
    string,
    {
      account_status: 'invited' | 'active' | 'suspended' | 'deactivated';
      department: string;
      job_title: string;
      phone: string;
      employee_code: string;
      status_reason: string;
    }
  >();
  for (const row of staffRes.data ?? []) {
    staffMap.set(row.user_id, row);
  }

  const overrideMap = new Map<
    string,
    Array<{ permissionKey: string; effect: 'grant' | 'deny'; reason: string }>
  >();
  for (const ov of overrideRes.data ?? []) {
    const list = overrideMap.get(ov.user_id) ?? [];
    list.push({
      permissionKey: ov.permission_key,
      effect: ov.effect as 'grant' | 'deny',
      reason: ov.reason ?? '',
    });
    overrideMap.set(ov.user_id, list);
  }

  return {
    phase3SchemaReady,
    permissionsCatalog: (permRes.data ?? []).map((p) => ({
      key: p.key,
      module: p.module,
      description: p.description,
    })),
    admins: (profRes.data ?? []).map((a) => {
      const userRoles = (a.admin_user_roles ?? []) as Array<{
        role_id: string;
        admin_roles?: { key?: string; name?: string } | null;
      }>;
      const sp = staffMap.get(a.user_id);
      return {
        userId: a.user_id,
        email: a.email,
        displayName: a.display_name,
        isActive: a.is_active,
        accountStatus: sp?.account_status ?? (a.is_active ? 'active' : 'deactivated'),
        department: sp?.department ?? '',
        jobTitle: sp?.job_title ?? '',
        phone: sp?.phone ?? '',
        employeeCode: sp?.employee_code ?? '',
        statusReason: sp?.status_reason ?? '',
        roleIds: userRoles.map((ur) => ur.role_id),
        roleKeys: userRoles.map((ur) => ur.admin_roles?.key ?? '').filter(Boolean),
        roleNames: userRoles.map((ur) => ur.admin_roles?.name ?? '').filter(Boolean),
        overrides: overrideMap.get(a.user_id) ?? [],
        createdAt: a.created_at,
      };
    }),
    roles: (roleRes.data ?? []).map((r) => ({
      id: r.id,
      key: r.key,
      name: r.name,
      description: r.description,
      permissions: ((r.admin_role_permissions ?? []) as Array<{ permission_key: string }>).map(
        (p) => p.permission_key,
      ),
    })),
  };
}

export async function assignAdminRole(
  params: { targetUserId: string; roleId: string; assign: boolean },
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { data: userRes } = await client.auth.getUser();
  if (params.assign) {
    const { error } = await client.from('admin_user_roles').upsert(
      {
        user_id: params.targetUserId,
        role_id: params.roleId,
        assigned_by: userRes.user?.id ?? null,
      },
      { onConflict: 'user_id,role_id' },
    );
    if (error) throw new Error(error.message);
  } else {
    const { error } = await client
      .from('admin_user_roles')
      .delete()
      .eq('user_id', params.targetUserId)
      .eq('role_id', params.roleId);
    if (error) throw new Error(error.message);
  }
  await appendAuditLog({
    actorEmail,
    action: params.assign ? 'staff.role_assign' : 'staff.role_revoke',
    entityType: 'admin_profile',
    entityId: params.targetUserId,
    summary: `${params.assign ? 'Assigned' : 'Revoked'} role ${params.roleId} for ${params.targetUserId}`,
  });
}

export async function manageStaffMember(params: {
  targetUserId: string;
  email: string;
  displayName: string;
  department?: string;
  jobTitle?: string;
  phone?: string;
  employeeCode?: string;
  accountStatus: 'invited' | 'active' | 'suspended' | 'deactivated';
  statusReason?: string;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('admin_manage_staff_member', {
    p_target_user_id: params.targetUserId,
    p_email: params.email,
    p_display_name: params.displayName,
    p_department: params.department ?? '',
    p_job_title: params.jobTitle ?? '',
    p_phone: params.phone ?? '',
    p_employee_code: params.employeeCode ?? '',
    p_account_status: params.accountStatus,
    p_status_reason: params.statusReason ?? '',
  });
  if (error) throw new Error(error.message);
}

export async function createOrInviteStaffViaEdgeFunction(params: {
  authMode: 'invite' | 'password';
  email: string;
  password?: string;
  displayName: string;
  department: string;
  jobTitle: string;
  phone: string;
  employeeCode: string;
  roleIds: string[];
  accountStatus: 'invited' | 'active' | 'suspended';
}): Promise<{ userId: string; email: string; accountStatus: string }> {
  const client = requireSupabase();
  const redirectTo = buildAppRedirectUrl('/staff');
  const action = params.authMode === 'password' ? 'create' : 'invite';
  const { data, error } = await client.functions.invoke('admin-invite-staff', {
    body: {
      action,
      email: params.email,
      password: params.authMode === 'password' ? params.password : undefined,
      displayName: params.displayName,
      department: params.department,
      jobTitle: params.jobTitle,
      phone: params.phone,
      employeeCode: params.employeeCode,
      roleIds: params.roleIds,
      accountStatus: params.accountStatus,
      redirectTo,
    },
  });
  if (error) {
    throw new Error(
      `${error.message} — Deploy Edge Function admin-invite-staff for direct Auth creation/invites, or use Link Auth UUID below.`,
    );
  }
  const payload = data as {
    error?: string;
    userId?: string;
    email?: string;
    accountStatus?: string;
  } | null;
  if (payload?.error) throw new Error(payload.error);
  return {
    userId: payload?.userId ?? '',
    email: payload?.email ?? params.email,
    accountStatus: payload?.accountStatus ?? params.accountStatus,
  };
}

export async function resendStaffInvitation(params: {
  targetUserId: string;
  email: string;
}): Promise<void> {
  const client = requireSupabase();
  const redirectTo = buildAppRedirectUrl('/staff');
  const { data, error } = await client.functions.invoke('admin-invite-staff', {
    body: {
      action: 'resend_invite',
      targetUserId: params.targetUserId,
      email: params.email,
      redirectTo,
    },
  });
  if (error) {
    throw new Error(
      `${error.message} — Resending invitations requires Edge Function admin-invite-staff.`,
    );
  }
  const payload = data as { error?: string } | null;
  if (payload?.error) throw new Error(payload.error);
}

export async function resetStaffAccess(
  params: { targetUserId: string; email: string },
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const redirectTo = buildAppRedirectUrl('/staff');

  const { data, error } = await client.functions.invoke('admin-invite-staff', {
    body: {
      action: 'reset_access',
      targetUserId: params.targetUserId,
      email: params.email,
      redirectTo,
    },
  });
  const payload = data as { error?: string } | null;
  if (!error && !payload?.error) {
    return;
  }

  // Safe fallback via standard Supabase Auth password recovery email + audit log
  const { error: resetErr } = await client.auth.resetPasswordForEmail(params.email, {
    redirectTo,
  });
  if (resetErr) throw new Error(resetErr.message);

  await appendAuditLog({
    actorEmail,
    action: 'staff.reset_access',
    entityType: 'staff_profile',
    entityId: params.targetUserId,
    summary: `Triggered password reset email for ${params.email}`,
  });
}

export async function updateStaffAccountStatus(params: {
  member: AdminProfileWithRoles;
  accountStatus: 'invited' | 'active' | 'suspended' | 'deactivated';
  statusReason?: string;
}): Promise<void> {
  const client = requireSupabase();
  // Try Edge Function first so active sessions/refresh tokens are revoked when suspended/deactivated
  const { data, error } = await client.functions.invoke('admin-invite-staff', {
    body: {
      action: 'set_status',
      targetUserId: params.member.userId,
      accountStatus: params.accountStatus,
      statusReason: params.statusReason ?? '',
    },
  });
  const payload = data as { error?: string } | null;
  if (!error && !payload?.error) {
    return;
  }

  // Fallback directly to SQL RPC (if Edge Function not deployed yet)
  await manageStaffMember({
    targetUserId: params.member.userId,
    email: params.member.email,
    displayName: params.member.displayName,
    department: params.member.department ?? '',
    jobTitle: params.member.jobTitle ?? '',
    phone: params.member.phone ?? '',
    employeeCode: params.member.employeeCode ?? '',
    accountStatus: params.accountStatus,
    statusReason: params.statusReason ?? '',
  });
}

export async function setUserPermissionOverride(params: {
  targetUserId: string;
  permissionKey: string;
  effect: 'grant' | 'deny' | 'clear';
  reason?: string;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('admin_set_permission_override', {
    p_target_user_id: params.targetUserId,
    p_permission_key: params.permissionKey,
    p_effect: params.effect,
    p_reason: params.reason ?? '',
  });
  if (error) throw new Error(error.message);
}

export async function listAdminNotifications(): Promise<AdminNotificationRecord[]> {
  const client = requireSupabase();
  const { data: userRes } = await client.auth.getUser();
  const [notifRes, readRes] = await Promise.all([
    client
      .from('admin_notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50),
    userRes.user
      ? client
          .from('admin_notification_reads')
          .select('notification_id')
          .eq('user_id', userRes.user.id)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (notifRes.error) throw new Error(notifRes.error.message);
  if (readRes.error) throw new Error(readRes.error.message);

  const readIds = new Set((readRes.data ?? []).map((r) => r.notification_id));
  return (notifRes.data ?? []).map((n) => ({
    id: n.id,
    title: n.title,
    message: n.message,
    severity: n.severity,
    entityType: n.entity_type,
    entityId: n.entity_id,
    isRead: readIds.has(n.id),
    createdAt: n.created_at,
  }));
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const client = requireSupabase();
  const { data: userRes } = await client.auth.getUser();
  if (!userRes.user) return;
  const { error } = await client
    .from('admin_notification_reads')
    .upsert(
      { notification_id: notificationId, user_id: userRes.user.id },
      { onConflict: 'notification_id,user_id' },
    );
  if (error) throw new Error(error.message);
}

export async function listAuditLogs(): Promise<AuditLogRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []).map((a) => ({
    id: a.id,
    actorEmail: a.actor_email,
    action: a.action,
    entityType: a.entity_type,
    entityId: a.entity_id,
    summary: a.summary,
    createdAt: a.created_at,
  }));
}

export async function getStoreSettings(): Promise<StoreSettingsRecord> {
  const client = requireSupabase();
  const { data, error } = await client.from('store_settings').select('*').eq('id', 1).single();
  if (error) throw new Error(error.message);
  const addrObj = (data.business_address ?? {}) as { line1?: string };
  return {
    storeName: data.store_name,
    legalBusinessName: data.legal_business_name,
    businessAddressText: addrObj.line1 ?? '',
    supportEmail: data.support_email,
    supportPhone: data.support_phone,
    defaultCurrency: data.default_currency,
    locale: data.locale,
    timezone: data.timezone,
    seoDefaultTitle: data.seo_default_title,
    seoDefaultDescription: data.seo_default_description,
    setupStatusNote: data.setup_status_note,
  };
}

export async function saveStoreSettings(
  input: StoreSettingsRecord,
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('store_settings')
    .update({
      store_name: input.storeName,
      legal_business_name: input.legalBusinessName,
      ...(input.businessAddressText !== undefined
        ? { business_address: { line1: input.businessAddressText } }
        : {}),
      support_email: input.supportEmail,
      support_phone: input.supportPhone,
      default_currency: input.defaultCurrency,
      locale: input.locale,
      timezone: input.timezone,
      seo_default_title: input.seoDefaultTitle,
      seo_default_description: input.seoDefaultDescription,
      setup_status_note: input.setupStatusNote,
    })
    .eq('id', 1);
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'store_settings.update',
    entityType: 'store_settings',
    entityId: '1',
    summary: 'Updated store settings',
  });
}

export async function getDashboardSnapshot(): Promise<{
  metrics: DashboardMetrics;
  recentOrders: OrderRecord[];
  recentMovements: InventoryMovementRecord[];
}> {
  const [orders, products, stocks, recentMovements] = await Promise.all([
    listOrders(),
    listProducts(),
    listInventoryStock(),
    listInventoryMovements(),
  ]);

  return {
    metrics: computeDashboardMetrics({ orders, products, stocks }),
    recentOrders: orders.slice(0, 5),
    recentMovements: recentMovements.slice(0, 5),
  };
}

// ============================================================================
// PHASE 4: PAYMENTS GATEWAY, RECONCILIATION, REFUNDS & PINCODE SHIPPING
// ============================================================================
export async function getPaymentGatewayAdminSettings(): Promise<PaymentGatewaySettingsRecord> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('payment_gateway_settings')
    .select('*')
    .eq('id', 1)
    .single();
  if (error) throw new Error(error.message);
  return {
    provider: 'razorpay',
    gatewayEnabled: Boolean(data.gateway_enabled),
    gatewayMode: data.gateway_mode === 'live' ? 'live' : 'test',
    liveModeApproved: Boolean(data.live_mode_approved),
    razorpayTestKeyId: data.razorpay_test_key_id ?? '',
    razorpayLiveKeyId: data.razorpay_live_key_id ?? '',
    currency: data.currency ?? 'INR',
    captureMode: data.capture_mode ?? 'automatic',
    codEnabled: Boolean(data.cod_enabled),
    codMinOrderInr: Number(data.cod_min_order_inr ?? 0),
    codMaxOrderInr: data.cod_max_order_inr !== null ? Number(data.cod_max_order_inr) : null,
    codFeeInr: Number(data.cod_fee_inr ?? 0),
    reservationTtlMinutes: Number(data.reservation_ttl_minutes ?? 20),
    webhookConfigured: Boolean(data.webhook_configured),
  };
}

export async function savePaymentGatewayAdminSettings(
  input: PaymentGatewaySettingsRecord,
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const cleanTestKey = input.razorpayTestKeyId.trim();
  const cleanLiveKey = input.razorpayLiveKeyId.trim();
  if (cleanTestKey && !cleanTestKey.startsWith('rzp_test_')) {
    throw new Error(
      'Razorpay Test Key ID must start with "rzp_test_". Never paste a Key Secret here.',
    );
  }
  if (cleanLiveKey && !cleanLiveKey.startsWith('rzp_live_')) {
    throw new Error(
      'Razorpay Live Key ID must start with "rzp_live_". Never paste a Key Secret here.',
    );
  }
  if (input.gatewayMode === 'live' && !input.liveModeApproved) {
    throw new Error('Explicit Live Mode Approval must be checked before switching to Live Mode.');
  }
  const { error } = await client
    .from('payment_gateway_settings')
    .update({
      gateway_enabled: input.gatewayEnabled,
      gateway_mode: input.gatewayMode,
      live_mode_approved: input.liveModeApproved,
      razorpay_test_key_id: cleanTestKey,
      razorpay_live_key_id: cleanLiveKey,
      cod_enabled: input.codEnabled,
      cod_min_order_inr: input.codMinOrderInr,
      cod_max_order_inr: input.codMaxOrderInr,
      cod_fee_inr: input.codFeeInr,
      reservation_ttl_minutes: input.reservationTtlMinutes,
      webhook_configured: input.webhookConfigured,
      updated_at: new Date().toISOString(),
    })
    .eq('id', 1);
  if (error) throw new Error(error.message);

  await appendAuditLog({
    actorEmail,
    action: 'payment_gateway_settings.update',
    entityType: 'payment_gateway_settings',
    entityId: '1',
    summary: `Updated Razorpay settings (enabled=${input.gatewayEnabled}, mode=${input.gatewayMode}, cod=${input.codEnabled})`,
  });
}

export async function listPaymentTransactionsAndWebhooks(): Promise<{
  transactions: PaymentTransactionRecord[];
  webhooks: PaymentWebhookEventRecord[];
  refunds: PaymentRefundRecord[];
}> {
  const client = requireSupabase();
  const [txRes, whRes, refRes] = await Promise.all([
    client
      .from('payments')
      .select('*, orders(order_number)')
      .order('created_at', { ascending: false })
      .limit(100),
    client
      .from('payment_webhook_events')
      .select('*')
      .order('received_at', { ascending: false })
      .limit(100),
    client
      .from('payment_refunds')
      .select('*, orders(order_number)')
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  if (txRes.error) throw new Error(txRes.error.message);
  if (whRes.error) throw new Error(whRes.error.message);
  if (refRes.error) throw new Error(refRes.error.message);

  return {
    transactions: (txRes.data ?? []).map((t) => ({
      id: t.id,
      orderId: t.order_id,
      orderNumber: (t.orders as { order_number?: string } | null)?.order_number ?? t.order_id,
      provider: t.provider,
      mode: t.mode,
      status: t.status,
      amountInr: Number(t.amount_inr),
      amountPaise: Number(t.amount_paise),
      razorpayOrderId: t.razorpay_order_id,
      razorpayPaymentId: t.razorpay_payment_id,
      razorpaySignatureVerified: Boolean(t.razorpay_signature_verified),
      methodDetail: t.method_detail ?? '',
      failureDescription: t.failure_description ?? '',
      capturedAt: t.captured_at,
      createdAt: t.created_at,
    })),
    webhooks: (whRes.data ?? []).map((w) => ({
      id: w.id,
      eventId: w.event_id,
      eventType: w.event_type,
      razorpayOrderId: w.razorpay_order_id,
      razorpayPaymentId: w.razorpay_payment_id,
      signatureVerified: Boolean(w.signature_verified),
      processingStatus: w.processing_status,
      processingNote: w.processing_note ?? '',
      receivedAt: w.received_at,
    })),
    refunds: (refRes.data ?? []).map((r) => ({
      id: r.id,
      orderId: r.order_id,
      orderNumber: (r.orders as { order_number?: string } | null)?.order_number ?? r.order_id,
      razorpayRefundId: r.razorpay_refund_id,
      razorpayPaymentId: r.razorpay_payment_id,
      mode: r.mode,
      amountInr: Number(r.amount_inr),
      status: r.status,
      reason: r.reason ?? '',
      createdAt: r.created_at,
    })),
  };
}

async function extractAdminInvokeError(error: unknown, fallback: string): Promise<string> {
  if (error && typeof error === 'object' && 'context' in error) {
    const ctx = (error as { context?: unknown }).context;
    if (ctx instanceof Response) {
      try {
        const parsed = (await ctx.clone().json()) as { error?: string; message?: string };
        if (parsed?.error) return parsed.error;
        if (parsed?.message) return parsed.message;
      } catch {
        // Fallback below
      }
    }
  }
  return error instanceof Error && error.message ? error.message : fallback;
}

export async function testRazorpayApiConnection(): Promise<{
  ok: boolean;
  mode: string;
  keyId: string;
  gatewayEnabled: boolean;
  webhookSecretConfigured: boolean;
}> {
  const client = requireSupabase();
  const { data, error } = await client.functions.invoke('razorpay-reconcile', {
    body: { action: 'verify_credentials' },
  });
  if (error) {
    throw new Error(await extractAdminInvokeError(error, 'Razorpay credential test failed.'));
  }
  const payload = data as {
    error?: string;
    ok?: boolean;
    mode?: string;
    keyId?: string;
    gatewayEnabled?: boolean;
    webhookSecretConfigured?: boolean;
  } | null;
  if (payload?.error || !payload?.ok) {
    throw new Error(payload?.error || 'Razorpay credential verification failed.');
  }
  return {
    ok: true,
    mode: payload.mode ?? 'test',
    keyId: payload.keyId ?? '',
    gatewayEnabled: Boolean(payload.gatewayEnabled),
    webhookSecretConfigured: Boolean(payload.webhookSecretConfigured),
  };
}

export async function reconcileOrderPayment(orderId: string): Promise<{
  reconciledStatus: string;
  razorpayPaymentId?: string;
  invoiceNumber?: string | null;
}> {
  const client = requireSupabase();
  const { data, error } = await client.functions.invoke('razorpay-reconcile', {
    body: { orderId },
  });
  if (error) throw new Error(await extractAdminInvokeError(error, 'Reconciliation failed.'));
  const payload = data as {
    error?: string;
    reconciledStatus?: string;
    razorpayPaymentId?: string;
    invoiceNumber?: string | null;
  } | null;
  if (payload?.error) throw new Error(payload.error);
  return {
    reconciledStatus: payload?.reconciledStatus ?? 'unknown',
    razorpayPaymentId: payload?.razorpayPaymentId,
    invoiceNumber: payload?.invoiceNumber,
  };
}

export async function initiateRazorpayRefund(params: {
  orderId: string;
  returnRequestId?: string;
  amountInr: number;
  reason: string;
}): Promise<{ refundId: string; status: string; amountInr: number; paymentStatus: string }> {
  const client = requireSupabase();
  const { data, error } = await client.functions.invoke('razorpay-refund', {
    body: params,
  });
  if (error) throw new Error(await extractAdminInvokeError(error, 'Refund invocation failed.'));
  const payload = data as {
    error?: string;
    refundId?: string;
    status?: string;
    amountInr?: number;
    paymentStatus?: string;
  } | null;
  if (payload?.error || !payload?.refundId) {
    throw new Error(payload?.error || 'Refund invocation failed.');
  }
  return {
    refundId: payload.refundId,
    status: payload.status ?? 'pending',
    amountInr: Number(payload.amountInr ?? params.amountInr),
    paymentStatus: payload.paymentStatus ?? 'refund_pending',
  };
}

export async function toggleTaxRateActive(
  rateId: string,
  isActive: boolean,
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('tax_rates')
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq('id', rateId);
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'tax_rate.toggle',
    entityType: 'tax_rate',
    entityId: rateId,
    summary: `Set tax rate ${rateId} active=${isActive}`,
  });
}

export async function listShippingPincodeRules(): Promise<ShippingPincodeRuleRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('shipping_pincode_rules')
    .select('*, shipping_zones(name)')
    .order('pincode_prefix');
  if (error) {
    // Gracefully return empty if Phase 4 SQL not yet run
    return [];
  }
  return (data ?? []).map((r) => ({
    id: r.id,
    pincodePrefix: r.pincode_prefix,
    zoneId: r.zone_id,
    zoneName: (r.shipping_zones as { name?: string } | null)?.name ?? '',
    state: r.state ?? '',
    isServiceable: Boolean(r.is_serviceable),
    codAllowed: Boolean(r.cod_allowed),
    estimatedDaysMin: r.estimated_days_min,
    estimatedDaysMax: r.estimated_days_max,
    shippingOverrideInr: r.shipping_override_inr !== null ? Number(r.shipping_override_inr) : null,
    notes: r.notes ?? '',
    isActive: Boolean(r.is_active),
  }));
}

export async function saveShippingPincodeRule(
  input: {
    pincodePrefix: string;
    zoneId: string | null;
    state: string;
    isServiceable: boolean;
    codAllowed: boolean;
    estimatedDaysMin: number | null;
    estimatedDaysMax: number | null;
    shippingOverrideInr: number | null;
    notes: string;
  },
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const cleanPrefix = input.pincodePrefix.replace(/\D/g, '');
  if (cleanPrefix.length < 3 || cleanPrefix.length > 6) {
    throw new Error('PIN code / prefix must be 3 to 6 digits.');
  }
  const { error } = await client.from('shipping_pincode_rules').upsert(
    {
      pincode_prefix: cleanPrefix,
      zone_id: input.zoneId,
      state: input.state.trim(),
      is_serviceable: input.isServiceable,
      cod_allowed: input.codAllowed,
      estimated_days_min: input.estimatedDaysMin,
      estimated_days_max: input.estimatedDaysMax,
      shipping_override_inr: input.shippingOverrideInr,
      notes: input.notes.trim(),
      is_active: true,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'pincode_prefix' },
  );
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'shipping_pincode_rule.upsert',
    entityType: 'shipping_pincode_rule',
    entityId: cleanPrefix,
    summary: `Saved PIN code rule ${cleanPrefix} (serviceable=${input.isServiceable}, cod=${input.codAllowed})`,
  });
}

export async function toggleShippingRuleActive(
  ruleId: string,
  isActive: boolean,
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('shipping_rules')
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq('id', ruleId);
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'shipping_rule.toggle',
    entityType: 'shipping_rule',
    entityId: ruleId,
    summary: `Set shipping rule ${ruleId} active=${isActive}`,
  });
}

export async function updateShippingZoneStates(
  zoneId: string,
  states: string[],
  actorEmail: string,
): Promise<void> {
  const client = requireSupabase();
  const cleanStates = states.map((s) => s.trim()).filter(Boolean);
  const { error } = await client
    .from('shipping_zones')
    .update({ states: cleanStates, updated_at: new Date().toISOString() })
    .eq('id', zoneId);
  if (error) throw new Error(error.message);
  await appendAuditLog({
    actorEmail,
    action: 'shipping_zone.update_states',
    entityType: 'shipping_zone',
    entityId: zoneId,
    summary: `Updated states (${cleanStates.length}) for shipping zone ${zoneId}`,
  });
}
