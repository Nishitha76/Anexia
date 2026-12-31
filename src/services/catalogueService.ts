import type { ProductCategory, ServiceResult } from '@/types/domain';
import { isSupabaseConfigured } from '@/lib/env';

/**
 * Clearly labeled taxonomy reference derived from confirmed business categories.
 * Not production inventory or priced SKUs.
 */
const DEMO_CATEGORIES: ProductCategory[] = [
  {
    id: 'cat-face-care',
    name: 'Face Care',
    slug: 'face-care',
    subcategories: ['Serums', 'Moisturizers', 'Cleansers', 'Face Creams'],
  },
  {
    id: 'cat-body-care',
    name: 'Body Care',
    slug: 'body-care',
    subcategories: ['Body Lotions', 'Body Oils', 'Body Washes'],
  },
  {
    id: 'cat-lip-care',
    name: 'Lip Care',
    slug: 'lip-care',
    subcategories: ['Lipsticks', 'Lip Balms'],
  },
  {
    id: 'cat-gift-sets',
    name: 'Gift Sets',
    slug: 'gift-sets',
    subcategories: ['Skincare Bundles', 'Gift Boxes'],
  },
];

/**
 * Catalogue boundary service. Returns confirmed category taxonomy during Phase 1
 * until Supabase tables are deployed in Phase 2.
 */
export async function getCategoryTaxonomy(): Promise<ServiceResult<ProductCategory[]>> {
  if (!isSupabaseConfigured) {
    return {
      data: DEMO_CATEGORIES,
      source: 'demo_seed',
      message: 'Supabase is not configured; displaying confirmed category structure (demo seed).',
    };
  }

  return {
    data: DEMO_CATEGORIES,
    source: 'demo_seed',
    message: 'Database migrations for catalogue tables are scheduled for Phase 2.',
  };
}
