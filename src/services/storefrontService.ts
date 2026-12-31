import { supabase } from '@/lib/supabase';
import { getPublicStorageUrl } from '@/services/adminService';
import { getEffectiveVariantPrice } from '@/lib/storefrontPricing';
import {
  STANDALONE_BANNERS,
  STANDALONE_BRANDS,
  STANDALONE_CATEGORIES,
  STANDALONE_COUPONS,
  STANDALONE_JOURNAL_POSTS,
  STANDALONE_PRODUCTS,
  STANDALONE_SETTINGS,
  STANDALONE_SHIPPING_RULES,
} from '@/lib/standaloneCatalogue';
import type {
  StorefrontBanner,
  StorefrontBrand,
  StorefrontCategory,
  StorefrontContentPost,
  StorefrontCouponOffer,
  StorefrontProduct,
  StorefrontProductImage,
  StorefrontReview,
  StorefrontSettings,
  StorefrontShippingRule,
  StorefrontVariant,
  StorefrontVariantAttribute,
} from '@/types/storefront';

function requireSupabase() {
  if (!supabase) {
    throw new Error(
      'Supabase client is unconfigured. Configure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.',
    );
  }
  return supabase;
}

export function resolveStorageMediaUrl(bucket: string, path: string): string {
  return getPublicStorageUrl(bucket, path);
}

const DEFAULT_SETTINGS: StorefrontSettings = {
  storeName: 'ANEXIA',
  defaultCurrency: 'INR',
  locale: 'en-IN',
  timezone: 'Asia/Kolkata',
  seoDefaultTitle: 'ANEXIA — Skincare & Beauty',
  seoDefaultDescription: 'Clean skincare and beauty essentials crafted for everyday skin comfort.',
};

export interface StorefrontOverviewData {
  settings: StorefrontSettings;
  categories: StorefrontCategory[];
  brands: StorefrontBrand[];
  banners: StorefrontBanner[];
  featuredProducts: StorefrontProduct[];
  approvedReviews: StorefrontReview[];
  journalPosts: StorefrontContentPost[];
  publicCoupons: StorefrontCouponOffer[];
  shippingRules: StorefrontShippingRule[];
}

interface RawVariantRow {
  id: string;
  product_id: string;
  sku: string;
  label: string;
  size_or_volume: string;
  shade_or_finish: string;
  currency: string;
  base_price: number | string;
  mrp: number | string | null;
  sale_price: number | string | null;
  sale_starts_at: string | null;
  sale_ends_at: string | null;
  weight_grams: number;
  is_default: boolean;
  is_active: boolean;
  product_variant_attribute_values?: Array<{
    product_attribute_values?: {
      value: string;
      swatch_hex: string | null;
      product_attributes?: { code: string; name: string } | null;
    } | null;
  }>;
}

interface RawProductRow {
  id: string;
  brand_id: string;
  category_id: string;
  slug: string;
  name: string;
  short_description: string;
  description: string;
  ingredients_full: string;
  directions_for_use: string;
  intended_use: string;
  skin_type_notes: string;
  warnings: string;
  storage_instructions: string;
  is_featured: boolean;
  created_at: string;
  brands?: { name: string; slug: string } | null;
  categories?: { name: string; slug: string; parent_id: string | null } | null;
  product_variants?: RawVariantRow[];
  product_images?: Array<{
    id: string;
    product_id: string;
    variant_id: string | null;
    storage_bucket: string;
    storage_path: string;
    alt_text: string;
    sort_order: number;
    is_primary: boolean;
  }>;
}

async function fetchVariantAvailabilityMap(variantIds: string[]): Promise<
  Map<
    string,
    {
      inStock: boolean;
      stockStatus: 'in_stock' | 'low_stock' | 'out_of_stock';
      maxOrderable: number;
    }
  >
> {
  const map = new Map<
    string,
    {
      inStock: boolean;
      stockStatus: 'in_stock' | 'low_stock' | 'out_of_stock';
      maxOrderable: number;
    }
  >();
  if (variantIds.length === 0 || !supabase) return map;

  const { data, error } = await supabase.rpc('get_storefront_variant_availability', {
    p_variant_ids: variantIds,
  });
  if (error || !Array.isArray(data)) return map;

  for (const row of data) {
    const r = row as {
      variant_id: string;
      in_stock: boolean;
      stock_status: 'in_stock' | 'low_stock' | 'out_of_stock';
      max_orderable: number;
    };
    map.set(r.variant_id, {
      inStock: Boolean(r.in_stock),
      stockStatus: r.stock_status ?? 'out_of_stock',
      maxOrderable: Number(r.max_orderable ?? 0),
    });
  }
  return map;
}

async function fetchApprovedRatingMap(
  productIds: string[],
): Promise<Map<string, { average: number | null; count: number }>> {
  const map = new Map<string, { average: number | null; count: number }>();
  if (productIds.length === 0 || !supabase) return map;

  const { data, error } = await supabase
    .from('product_reviews')
    .select('product_id, rating')
    .eq('moderation_status', 'approved')
    .in('product_id', productIds);
  if (error || !data) return map;

  const acc = new Map<string, { sum: number; count: number }>();
  for (const r of data) {
    const prev = acc.get(r.product_id) ?? { sum: 0, count: 0 };
    acc.set(r.product_id, { sum: prev.sum + Number(r.rating), count: prev.count + 1 });
  }
  for (const [pid, stats] of acc.entries()) {
    map.set(pid, {
      average: Number((stats.sum / stats.count).toFixed(1)),
      count: stats.count,
    });
  }
  return map;
}

export async function hydrateProducts(rows: RawProductRow[]): Promise<StorefrontProduct[]> {
  const variantIds = rows.flatMap((r) => (r.product_variants ?? []).map((v) => v.id));
  const productIds = rows.map((r) => r.id);

  const [stockMap, ratingMap] = await Promise.all([
    fetchVariantAvailabilityMap(variantIds),
    fetchApprovedRatingMap(productIds),
  ]);

  return rows.map((row) => {
    const variants: StorefrontVariant[] = (row.product_variants ?? [])
      .filter((v) => v.is_active)
      .map((v): StorefrontVariant => {
        const stock = stockMap.get(v.id) ?? {
          inStock: false,
          stockStatus: 'out_of_stock' as const,
          maxOrderable: 0,
        };
        const attributes: StorefrontVariantAttribute[] = (v.product_variant_attribute_values ?? [])
          .map((av) => {
            const val = av.product_attribute_values;
            if (!val?.product_attributes) return null;
            return {
              attributeCode: val.product_attributes.code,
              attributeName: val.product_attributes.name,
              value: val.value,
              swatchHex: val.swatch_hex,
            };
          })
          .filter((item): item is StorefrontVariantAttribute => Boolean(item));

        return {
          id: v.id,
          productId: v.product_id,
          sku: v.sku,
          label: v.label,
          sizeOrVolume: v.size_or_volume ?? '',
          shadeOrFinish: v.shade_or_finish ?? '',
          currency: v.currency ?? 'INR',
          basePrice: Number(v.base_price),
          mrp: v.mrp !== null && v.mrp !== undefined ? Number(v.mrp) : null,
          salePrice:
            v.sale_price !== null && v.sale_price !== undefined ? Number(v.sale_price) : null,
          saleStartsAt: v.sale_starts_at,
          saleEndsAt: v.sale_ends_at,
          weightGrams: Number(v.weight_grams ?? 0),
          isDefault: Boolean(v.is_default),
          inStock: stock.inStock,
          stockStatus: stock.stockStatus,
          maxOrderable: stock.maxOrderable,
          attributes,
        };
      })
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault));

    const images: StorefrontProductImage[] = (row.product_images ?? [])
      .map((img): StorefrontProductImage => ({
        id: img.id,
        productId: img.product_id,
        variantId: img.variant_id,
        storageBucket: img.storage_bucket || 'product-media',
        storagePath: img.storage_path,
        altText: img.alt_text || row.name,
        sortOrder: Number(img.sort_order ?? 0),
        isPrimary: Boolean(img.is_primary),
      }))
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.sortOrder - b.sortOrder);

    const rating = ratingMap.get(row.id) ?? { average: null, count: 0 };

    return {
      id: row.id,
      brandId: row.brand_id,
      brandName: row.brands?.name ?? 'ANEXIA',
      brandSlug: row.brands?.slug ?? 'anexia',
      categoryId: row.category_id,
      categoryName: row.categories?.name ?? '',
      categorySlug: row.categories?.slug ?? '',
      parentCategoryId: row.categories?.parent_id ?? null,
      slug: row.slug,
      name: row.name,
      shortDescription: row.short_description,
      description: row.description,
      ingredientsFull: row.ingredients_full,
      directionsForUse: row.directions_for_use,
      intendedUse: row.intended_use,
      skinTypeNotes: row.skin_type_notes,
      warnings: row.warnings,
      storageInstructions: row.storage_instructions,
      isFeatured: Boolean(row.is_featured),
      createdAt: row.created_at,
      variants,
      images,
      ratingAverage: rating.average,
      reviewCount: rating.count,
    };
  });
}

const PRODUCT_SELECT = `
  id, brand_id, category_id, slug, name, short_description, description,
  ingredients_full, directions_for_use, intended_use, skin_type_notes,
  warnings, storage_instructions, is_featured, created_at,
  brands(name, slug),
  categories(name, slug, parent_id),
  product_variants(
    id, product_id, sku, label, size_or_volume, shade_or_finish, currency,
    base_price, mrp, sale_price, sale_starts_at, sale_ends_at, weight_grams,
    is_default, is_active,
    product_variant_attribute_values(
      product_attribute_values(
        value, swatch_hex,
        product_attributes(code, name)
      )
    )
  ),
  product_images(id, product_id, variant_id, storage_bucket, storage_path, alt_text, sort_order, is_primary)
`;

export async function getStorefrontSettings(): Promise<StorefrontSettings> {
  if (!supabase) {
    return STANDALONE_SETTINGS;
  }
  const client = supabase;
  const { data, error } = await client.rpc('get_storefront_settings');
  if (error || !Array.isArray(data) || data.length === 0) {
    return DEFAULT_SETTINGS;
  }
  const row = data[0] as {
    store_name: string;
    default_currency: string;
    locale: string;
    timezone: string;
    seo_default_title: string;
    seo_default_description: string;
  };
  return {
    storeName: row.store_name || 'ANEXIA',
    defaultCurrency: row.default_currency || 'INR',
    locale: row.locale || 'en-IN',
    timezone: row.timezone || 'Asia/Kolkata',
    seoDefaultTitle: row.seo_default_title || DEFAULT_SETTINGS.seoDefaultTitle,
    seoDefaultDescription: row.seo_default_description || DEFAULT_SETTINGS.seoDefaultDescription,
  };
}

export async function getStorefrontTaxonomy(): Promise<{
  categories: StorefrontCategory[];
  brands: StorefrontBrand[];
}> {
  if (!supabase) {
    return {
      categories: STANDALONE_CATEGORIES,
      brands: STANDALONE_BRANDS,
    };
  }
  const client = supabase;
  const [catRes, brandRes] = await Promise.all([
    client
      .from('categories')
      .select('id, parent_id, slug, name, description, image_storage_path, sort_order')
      .eq('is_active', true)
      .order('sort_order')
      .order('name'),
    client
      .from('brands')
      .select('id, slug, name, description, logo_storage_path, is_store_brand')
      .eq('is_active', true)
      .order('is_store_brand', { ascending: false })
      .order('name'),
  ]);
  if (catRes.error) throw new Error(catRes.error.message);
  if (brandRes.error) throw new Error(brandRes.error.message);

  return {
    categories: (catRes.data ?? []).map((c) => ({
      id: c.id,
      parentId: c.parent_id,
      slug: c.slug,
      name: c.name,
      description: c.description,
      imageStoragePath: c.image_storage_path,
      sortOrder: Number(c.sort_order ?? 0),
    })),
    brands: (brandRes.data ?? []).map((b) => ({
      id: b.id,
      slug: b.slug,
      name: b.name,
      description: b.description,
      logoStoragePath: b.logo_storage_path,
      isStoreBrand: Boolean(b.is_store_brand),
    })),
  };
}

export async function getStorefrontOverview(): Promise<StorefrontOverviewData> {
  if (!supabase) {
    return {
      settings: STANDALONE_SETTINGS,
      categories: STANDALONE_CATEGORIES,
      brands: STANDALONE_BRANDS,
      banners: STANDALONE_BANNERS,
      featuredProducts: STANDALONE_PRODUCTS,
      approvedReviews: [],
      journalPosts: STANDALONE_JOURNAL_POSTS,
      publicCoupons: STANDALONE_COUPONS,
      shippingRules: STANDALONE_SHIPPING_RULES,
    };
  }
  const client = supabase;

  const [
    settings,
    taxonomy,
    bannersRes,
    featuredRes,
    reviewsRes,
    postsRes,
    couponsRes,
    shippingRes,
  ] = await Promise.all([
    getStorefrontSettings(),
    getStorefrontTaxonomy(),
    client
      .from('homepage_banners')
      .select(
        'id, slot, title, subtitle, cta_label, cta_url, image_storage_path, image_alt, sort_order, starts_at, ends_at',
      )
      .eq('is_active', true)
      .order('sort_order'),
    client
      .from('products')
      .select(PRODUCT_SELECT)
      .eq('status', 'active')
      .order('is_featured', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(8),
    client
      .from('product_reviews')
      .select(
        'id, product_id, customer_id, author_name, rating, title, body, is_verified_purchase, moderation_status, created_at, products(name, slug)',
      )
      .eq('moderation_status', 'approved')
      .order('created_at', { ascending: false })
      .limit(6),
    client
      .from('content_posts')
      .select(
        'id, slug, title, excerpt, body_markdown, cover_image_path, cover_image_alt, category_label, author_name, published_at',
      )
      .eq('status', 'published')
      .order('published_at', { ascending: false })
      .limit(6),
    client
      .from('coupons')
      .select(
        'id, code, title, description, discount_type, discount_value, currency, min_order_amount, max_discount_amount, first_order_only, ends_at',
      )
      .eq('is_active', true)
      .eq('is_public', true)
      .order('created_at', { ascending: false })
      .limit(6),
    client
      .from('shipping_rules')
      .select(
        'id, name, currency, flat_rate, free_shipping_threshold, handling_note, shipping_zones(name)',
      )
      .eq('is_active', true)
      .order('created_at'),
  ]);

  if (bannersRes.error) throw new Error(bannersRes.error.message);
  if (featuredRes.error) throw new Error(featuredRes.error.message);

  const featuredProducts = await hydrateProducts(
    (featuredRes.data ?? []) as unknown as RawProductRow[],
  );

  return {
    settings,
    categories: taxonomy.categories,
    brands: taxonomy.brands,
    banners: (bannersRes.data ?? []).map((b) => ({
      id: b.id,
      slot: b.slot,
      title: b.title,
      subtitle: b.subtitle,
      ctaLabel: b.cta_label,
      ctaUrl: b.cta_url,
      imageStoragePath: b.image_storage_path,
      imageAlt: b.image_alt,
      sortOrder: Number(b.sort_order ?? 0),
      startsAt: b.starts_at,
      endsAt: b.ends_at,
    })),
    featuredProducts,
    approvedReviews: (reviewsRes.data ?? []).map((r) => {
      const prod = r.products as unknown as { name?: string; slug?: string } | null;
      return {
        id: r.id,
        productId: r.product_id,
        productName: prod?.name,
        productSlug: prod?.slug,
        customerId: r.customer_id,
        authorName: r.author_name,
        rating: Number(r.rating),
        title: r.title,
        body: r.body,
        isVerifiedPurchase: Boolean(r.is_verified_purchase),
        moderationStatus: r.moderation_status,
        createdAt: r.created_at,
      };
    }),
    journalPosts: (postsRes.data ?? []).map((p) => ({
      id: p.id,
      slug: p.slug,
      title: p.title,
      excerpt: p.excerpt,
      bodyMarkdown: p.body_markdown,
      coverImagePath: p.cover_image_path,
      coverImageAlt: p.cover_image_alt,
      categoryLabel: p.category_label,
      authorName: p.author_name,
      publishedAt: p.published_at,
    })),
    publicCoupons: (couponsRes.data ?? []).map((c) => ({
      id: c.id,
      code: c.code,
      title: c.title,
      description: c.description,
      discountType: c.discount_type,
      discountValue: Number(c.discount_value),
      currency: c.currency || 'INR',
      minOrderAmount: Number(c.min_order_amount ?? 0),
      maxDiscountAmount: c.max_discount_amount !== null ? Number(c.max_discount_amount) : null,
      firstOrderOnly: Boolean(c.first_order_only),
      endsAt: c.ends_at,
    })),
    shippingRules: (shippingRes.data ?? []).map((sr) => {
      const zone = sr.shipping_zones as unknown as { name?: string } | null;
      return {
        id: sr.id,
        zoneName: zone?.name ?? 'India',
        ruleName: sr.name,
        currency: sr.currency || 'INR',
        flatRate: Number(sr.flat_rate ?? 0),
        freeShippingThreshold:
          sr.free_shipping_threshold !== null ? Number(sr.free_shipping_threshold) : null,
        handlingNote: sr.handling_note ?? '',
      };
    }),
  };
}

export type CatalogueSortOption = 'featured' | 'newest' | 'price_asc' | 'price_desc' | 'best_rated';

export interface ListCatalogueParams {
  categorySlug?: string;
  brandSlug?: string;
  search?: string;
  inStockOnly?: boolean;
  minPrice?: number;
  maxPrice?: number;
  variantOption?: string;
  minRating?: number;
  sort?: CatalogueSortOption;
  page?: number;
  pageSize?: number;
}

export async function listStorefrontCatalogue(params: ListCatalogueParams): Promise<{
  items: StorefrontProduct[];
  totalCount: number;
  availableOptions: string[];
  hasRatings: boolean;
}> {
  const taxonomy = await getStorefrontTaxonomy();

  let categoryIds: string[] | null = null;
  if (params.categorySlug) {
    const matchedCat = taxonomy.categories.find((c) => c.slug === params.categorySlug);
    if (!matchedCat) {
      return { items: [], totalCount: 0, availableOptions: [], hasRatings: false };
    }
    const childIds = taxonomy.categories
      .filter((c) => c.parentId === matchedCat.id)
      .map((c) => c.id);
    categoryIds = [matchedCat.id, ...childIds];
  }

  let brandId: string | null = null;
  if (params.brandSlug) {
    const matchedBrand = taxonomy.brands.find((b) => b.slug === params.brandSlug);
    if (!matchedBrand) {
      return { items: [], totalCount: 0, availableOptions: [], hasRatings: false };
    }
    brandId = matchedBrand.id;
  }

  let hydrated: StorefrontProduct[];
  if (!supabase) {
    const searchLower = params.search?.trim().toLowerCase() ?? '';
    hydrated = STANDALONE_PRODUCTS.filter((p) => {
      if (categoryIds && !categoryIds.includes(p.categoryId)) return false;
      if (brandId && p.brandId !== brandId) return false;
      if (
        searchLower &&
        !p.name.toLowerCase().includes(searchLower) &&
        !p.slug.toLowerCase().includes(searchLower) &&
        !p.shortDescription.toLowerCase().includes(searchLower) &&
        !p.description.toLowerCase().includes(searchLower)
      ) {
        return false;
      }
      return true;
    });
  } else {
    const client = supabase;
    let query = client
      .from('products')
      .select(PRODUCT_SELECT)
      .eq('status', 'active')
      .order('is_featured', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(120);

    if (categoryIds) {
      query = query.in('category_id', categoryIds);
    }
    if (brandId) {
      query = query.eq('brand_id', brandId);
    }
    if (params.search?.trim()) {
      const term = params.search.trim().replace(/[%_]/g, '');
      query = query.or(
        `name.ilike.%${term}%,slug.ilike.%${term}%,short_description.ilike.%${term}%,description.ilike.%${term}%`,
      );
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    hydrated = await hydrateProducts((data ?? []) as unknown as RawProductRow[]);
  }

  const optionSet = new Set<string>();
  let hasRatings = false;
  for (const p of hydrated) {
    if (p.ratingAverage !== null) hasRatings = true;
    for (const v of p.variants) {
      if (v.sizeOrVolume) optionSet.add(v.sizeOrVolume);
      if (v.shadeOrFinish) optionSet.add(v.shadeOrFinish);
      for (const a of v.attributes) {
        optionSet.add(a.value);
      }
    }
  }

  const filtered = hydrated.filter((p) => {
    const activePrices = p.variants.map((v) => getEffectiveVariantPrice(v));
    const minVarPrice = activePrices.length > 0 ? Math.min(...activePrices) : 0;

    if (params.inStockOnly && !p.variants.some((v) => v.inStock)) return false;
    if (params.minPrice !== undefined && minVarPrice < params.minPrice) return false;
    if (params.maxPrice !== undefined && minVarPrice > params.maxPrice) return false;
    if (params.minRating !== undefined && (p.ratingAverage ?? 0) < params.minRating) return false;
    if (params.variantOption) {
      const target = params.variantOption.toLowerCase();
      const hasOpt = p.variants.some(
        (v) =>
          v.sizeOrVolume.toLowerCase() === target ||
          v.shadeOrFinish.toLowerCase() === target ||
          v.attributes.some((a) => a.value.toLowerCase() === target),
      );
      if (!hasOpt) return false;
    }
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    const priceA = a.variants[0] ? getEffectiveVariantPrice(a.variants[0]) : 0;
    const priceB = b.variants[0] ? getEffectiveVariantPrice(b.variants[0]) : 0;
    if (params.sort === 'price_asc') {
      return priceA - priceB || a.name.localeCompare(b.name);
    }
    if (params.sort === 'price_desc') {
      return priceB - priceA || a.name.localeCompare(b.name);
    }
    if (params.sort === 'newest') {
      return b.createdAt.localeCompare(a.createdAt) || a.name.localeCompare(b.name);
    }
    if (params.sort === 'best_rated' && hasRatings) {
      return (b.ratingAverage ?? 0) - (a.ratingAverage ?? 0) || b.reviewCount - a.reviewCount;
    }
    return (
      Number(b.isFeatured) - Number(a.isFeatured) ||
      b.createdAt.localeCompare(a.createdAt) ||
      a.name.localeCompare(b.name)
    );
  });

  const pageSize = params.pageSize ?? 12;
  const page = Math.max(1, params.page ?? 1);
  const start = (page - 1) * pageSize;

  return {
    items: sorted.slice(start, start + pageSize),
    totalCount: sorted.length,
    availableOptions: Array.from(optionSet).sort(),
    hasRatings,
  };
}

export async function getStorefrontProductBySlug(slug: string): Promise<{
  product: StorefrontProduct | null;
  reviews: StorefrontReview[];
  relatedProducts: StorefrontProduct[];
}> {
  if (!supabase) {
    const product = STANDALONE_PRODUCTS.find((p) => p.slug === slug) ?? null;
    if (!product) {
      return { product: null, reviews: [], relatedProducts: [] };
    }
    const relatedProducts = STANDALONE_PRODUCTS.filter((p) => p.id !== product.id).slice(0, 4);
    return { product, reviews: [], relatedProducts };
  }
  const client = supabase;
  const { data, error } = await client
    .from('products')
    .select(PRODUCT_SELECT)
    .eq('slug', slug)
    .eq('status', 'active')
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) {
    return { product: null, reviews: [], relatedProducts: [] };
  }

  const [product] = await hydrateProducts([data as unknown as RawProductRow]);

  const [reviewsRes, relatedRes] = await Promise.all([
    client
      .from('product_reviews')
      .select(
        'id, product_id, customer_id, author_name, rating, title, body, is_verified_purchase, moderation_status, created_at',
      )
      .eq('product_id', product.id)
      .order('created_at', { ascending: false }),
    client
      .from('products')
      .select(PRODUCT_SELECT)
      .eq('status', 'active')
      .eq('category_id', product.categoryId)
      .neq('id', product.id)
      .limit(4),
  ]);

  if (reviewsRes.error) throw new Error(reviewsRes.error.message);
  const relatedProducts = relatedRes.data
    ? await hydrateProducts(relatedRes.data as unknown as RawProductRow[])
    : [];

  return {
    product,
    reviews: (reviewsRes.data ?? []).map((r) => ({
      id: r.id,
      productId: r.product_id,
      customerId: r.customer_id,
      authorName: r.author_name,
      rating: Number(r.rating),
      title: r.title,
      body: r.body,
      isVerifiedPurchase: Boolean(r.is_verified_purchase),
      moderationStatus: r.moderation_status,
      createdAt: r.created_at,
    })),
    relatedProducts,
  };
}

export async function listPublicCouponOffers(): Promise<StorefrontCouponOffer[]> {
  if (!supabase) {
    return STANDALONE_COUPONS;
  }
  const client = supabase;
  const { data, error } = await client
    .from('coupons')
    .select(
      'id, code, title, description, discount_type, discount_value, currency, min_order_amount, max_discount_amount, first_order_only, ends_at',
    )
    .eq('is_active', true)
    .eq('is_public', true)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return (data ?? []).map((c) => ({
    id: c.id,
    code: c.code,
    title: c.title,
    description: c.description,
    discountType: c.discount_type,
    discountValue: Number(c.discount_value),
    currency: c.currency || 'INR',
    minOrderAmount: Number(c.min_order_amount ?? 0),
    maxDiscountAmount: c.max_discount_amount !== null ? Number(c.max_discount_amount) : null,
    firstOrderOnly: Boolean(c.first_order_only),
    endsAt: c.ends_at,
  }));
}

export async function validateStorefrontCoupon(
  code: string,
  items: Array<{ variantId: string; quantity: number }>,
): Promise<{
  valid: boolean;
  code: string;
  title: string;
  discountAmount: number;
  reason: string;
}> {
  if (!supabase) {
    const normalized = code.trim().toUpperCase();
    const match = STANDALONE_COUPONS.find((c) => c.code === normalized);
    if (!match) {
      return {
        valid: false,
        code: normalized,
        title: '',
        discountAmount: 0,
        reason: 'Coupon code not found.',
      };
    }
    const subtotal = items.reduce((sum, entry) => {
      const variant = STANDALONE_PRODUCTS.flatMap((p) => p.variants).find(
        (v) => v.id === entry.variantId,
      );
      return sum + (variant ? getEffectiveVariantPrice(variant) * entry.quantity : 0);
    }, 0);
    if (subtotal < match.minOrderAmount) {
      return {
        valid: false,
        code: normalized,
        title: match.title,
        discountAmount: 0,
        reason: `Minimum order of ₹${match.minOrderAmount} required.`,
      };
    }
    const rawDiscount =
      match.discountType === 'percentage'
        ? Math.round((subtotal * match.discountValue) / 100)
        : match.discountValue;
    const discountAmount =
      match.maxDiscountAmount !== null
        ? Math.min(rawDiscount, match.maxDiscountAmount)
        : rawDiscount;
    return {
      valid: true,
      code: match.code,
      title: match.title,
      discountAmount,
      reason: `Applied ${match.code} (${match.title})`,
    };
  }
  const client = supabase;
  const { data, error } = await client.rpc('validate_storefront_coupon', {
    p_code: code.trim().toUpperCase(),
    p_items: items,
  });
  if (error) throw new Error(error.message);
  const row = Array.isArray(data) ? data[0] : data;
  return {
    valid: Boolean(row?.valid),
    code: String(row?.code ?? code.trim().toUpperCase()),
    title: String(row?.title ?? ''),
    discountAmount: Number(row?.discount_amount ?? 0),
    reason: String(row?.reason ?? 'Unable to validate coupon'),
  };
}

export async function submitCustomerReview(input: {
  productId: string;
  rating: number;
  title: string;
  body: string;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('submit_storefront_review', {
    p_product_id: input.productId,
    p_rating: input.rating,
    p_title: input.title,
    p_body: input.body,
  });
  if (error) throw new Error(error.message);
}

export async function deleteOwnPendingReview(reviewId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('delete_own_pending_review', { p_review_id: reviewId });
  if (error) throw new Error(error.message);
}

export async function listPublishedContentPosts(): Promise<StorefrontContentPost[]> {
  if (!supabase) {
    return STANDALONE_JOURNAL_POSTS;
  }
  const client = supabase;
  const { data, error } = await client
    .from('content_posts')
    .select(
      'id, slug, title, excerpt, body_markdown, cover_image_path, cover_image_alt, category_label, author_name, published_at',
    )
    .eq('status', 'published')
    .order('published_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((p) => ({
    id: p.id,
    slug: p.slug,
    title: p.title,
    excerpt: p.excerpt,
    bodyMarkdown: p.body_markdown,
    coverImagePath: p.cover_image_path,
    coverImageAlt: p.cover_image_alt,
    categoryLabel: p.category_label,
    authorName: p.author_name,
    publishedAt: p.published_at,
  }));
}

export async function submitSupportEnquiry(input: {
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  subject: string;
  message: string;
}): Promise<void> {
  const client = requireSupabase();
  const { data: userRes } = await client.auth.getUser();
  let customerId: string | null = null;
  if (userRes.user) {
    const { data: profId } = await client.rpc('current_customer_profile_id');
    customerId = typeof profId === 'string' ? profId : null;
  }

  const { error } = await client.from('support_enquiries').insert({
    customer_id: customerId,
    customer_name: input.customerName.trim(),
    customer_email: input.customerEmail.trim().toLowerCase(),
    customer_phone: input.customerPhone?.trim() ?? '',
    subject: input.subject.trim(),
    message: input.message.trim(),
    status: 'open',
    internal_note: '',
    assigned_to: null,
    order_id: null,
  });
  if (error) throw new Error(error.message);
}
