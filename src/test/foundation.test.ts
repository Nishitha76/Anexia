import { describe, expect, it } from 'vitest';
import { parsePublicEnv } from '@/lib/env';
import { formatInr } from '@/lib/format';
import { getCategoryTaxonomy } from '@/services/catalogueService';
import { getPaymentGatewayStatus } from '@/services/paymentService';
import {
  getStorefrontOverview,
  getStorefrontProductBySlug,
  listStorefrontCatalogue,
  validateStorefrontCoupon,
} from '@/services/storefrontService';
import { hydrateVariantLines } from '@/services/customerAccountService';

describe('Environment & Format Utilities', () => {
  it('parses empty public env safely with defaults', () => {
    const parsed = parsePublicEnv({});
    expect(parsed.VITE_APP_NAME).toBe('ANEXIA');
    expect(parsed.VITE_APP_ENV).toBe('development');
    expect(parsed.VITE_SUPABASE_URL).toBe('');
    expect(parsed.VITE_SUPABASE_PUBLISHABLE_KEY).toBe('');
    expect(parsed.VITE_SUPABASE_ANON_KEY).toBe('');
  });

  it('accepts VITE_SUPABASE_PUBLISHABLE_KEY in public env parsing', () => {
    const parsed = parsePublicEnv({
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    });
    expect(parsed.VITE_SUPABASE_URL).toBe('https://example.supabase.co');
    expect(parsed.VITE_SUPABASE_PUBLISHABLE_KEY).toBe('sb_publishable_test');
  });

  it('falls back safely when invalid VITE_SUPABASE_URL is supplied', () => {
    const parsed = parsePublicEnv({
      VITE_SUPABASE_URL: 'not-a-valid-url',
      VITE_SUPABASE_ANON_KEY: 'abc',
    });
    expect(parsed.VITE_SUPABASE_URL).toBe('');
  });

  it('formats INR currency properly for Indian numbering', () => {
    expect(formatInr(1499)).toContain('1,499');
  });

  it('returns confirmed product categories labeled as demo_seed before Supabase setup', async () => {
    const result = await getCategoryTaxonomy();
    expect(result.source).toBe('demo_seed');
    expect(result.data.map((c) => c.slug)).toEqual([
      'face-care',
      'body-care',
      'lip-care',
      'gift-sets',
    ]);
  });

  it('reports Razorpay and COD as unconfigured in Phase 1', () => {
    const status = getPaymentGatewayStatus();
    expect(status.primaryGateway).toBe('razorpay');
    expect(status.configured).toBe(false);
    expect(status.codEnabled).toBe(false);
  });

  it('serves standalone ANEXIA storefront catalogue cleanly when no Supabase project is connected', async () => {
    const overview = await getStorefrontOverview();
    expect(overview.settings.storeName).toBe('ANEXIA');
    expect(overview.categories.length).toBeGreaterThanOrEqual(4);
    expect(overview.featuredProducts.length).toBeGreaterThanOrEqual(4);

    const listing = await listStorefrontCatalogue({ categorySlug: 'face-care', inStockOnly: true });
    expect(listing.totalCount).toBeGreaterThanOrEqual(1);

    const detail = await getStorefrontProductBySlug('daily-barrier-serum');
    expect(detail.product?.name).toBe('Daily Barrier Serum');

    const cartLines = await hydrateVariantLines([{ variantId: 'anx-var-serum-30', quantity: 2 }]);
    expect(cartLines).toHaveLength(1);
    expect(cartLines[0].productName).toBe('Daily Barrier Serum');
    expect(cartLines[0].quantity).toBe(2);

    const coupon = await validateStorefrontCoupon('WELCOME10', [
      { variantId: 'anx-var-serum-30', quantity: 2 },
    ]);
    expect(coupon.valid).toBe(true);
    expect(coupon.discountAmount).toBeGreaterThan(0);
  });
});
