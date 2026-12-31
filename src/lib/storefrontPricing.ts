import type { StorefrontBanner, StorefrontReview, StorefrontVariant } from '@/types/storefront';

/**
 * Computes effective selling price for a variant, honoring active UTC sale windows.
 */
export function getEffectiveVariantPrice(
  variant: Pick<StorefrontVariant, 'basePrice' | 'salePrice' | 'saleStartsAt' | 'saleEndsAt'>,
  now: Date = new Date(),
): number {
  if (variant.salePrice === null) {
    return variant.basePrice;
  }
  const startsAtOk = !variant.saleStartsAt || now >= new Date(variant.saleStartsAt);
  const endsAtOk = !variant.saleEndsAt || now <= new Date(variant.saleEndsAt);
  return startsAtOk && endsAtOk ? variant.salePrice : variant.basePrice;
}

/**
 * Returns discount percentage ONLY when MRP strictly exceeds effective selling price.
 */
export function getVariantDiscountPercent(
  variant: Pick<
    StorefrontVariant,
    'basePrice' | 'mrp' | 'salePrice' | 'saleStartsAt' | 'saleEndsAt'
  >,
  now: Date = new Date(),
): number | null {
  const effective = getEffectiveVariantPrice(variant, now);
  const compareAt =
    variant.mrp !== null && variant.mrp > effective
      ? variant.mrp
      : variant.basePrice > effective
        ? variant.basePrice
        : null;
  if (!compareAt || compareAt <= effective) {
    return null;
  }
  const pct = Math.round(((compareAt - effective) / compareAt) * 100);
  return pct > 0 ? pct : null;
}

export function getVariantCompareAtPrice(
  variant: Pick<
    StorefrontVariant,
    'basePrice' | 'mrp' | 'salePrice' | 'saleStartsAt' | 'saleEndsAt'
  >,
  now: Date = new Date(),
): number | null {
  const effective = getEffectiveVariantPrice(variant, now);
  if (variant.mrp !== null && variant.mrp > effective) {
    return variant.mrp;
  }
  if (variant.basePrice > effective) {
    return variant.basePrice;
  }
  return null;
}

export function isBannerInWindow(
  banner: Pick<StorefrontBanner, 'startsAt' | 'endsAt'>,
  now: Date = new Date(),
): boolean {
  const startOk = !banner.startsAt || now >= new Date(banner.startsAt);
  const endOk = !banner.endsAt || now <= new Date(banner.endsAt);
  return startOk && endOk;
}

export function computeReviewSummary(
  reviews: Array<Pick<StorefrontReview, 'rating' | 'moderationStatus'>>,
): { average: number | null; count: number } {
  const approved = reviews.filter((r) => r.moderationStatus === 'approved');
  if (approved.length === 0) {
    return { average: null, count: 0 };
  }
  const sum = approved.reduce((acc, r) => acc + r.rating, 0);
  return {
    average: Number((sum / approved.length).toFixed(1)),
    count: approved.length,
  };
}
