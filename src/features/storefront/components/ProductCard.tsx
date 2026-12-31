import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Heart, Star } from 'lucide-react';
import { Button } from '@/components/Button';
import { formatMoney } from '@/lib/adminRules';
import {
  getEffectiveVariantPrice,
  getVariantCompareAtPrice,
  getVariantDiscountPercent,
} from '@/lib/storefrontPricing';
import { resolveStorageMediaUrl } from '@/services/storefrontService';
import type { StorefrontProduct } from '@/types/storefront';
import { useCart } from '../context/cartContextValue';
import { useCustomer } from '../context/customerContextValue';

export function ProductCard({ product }: { product: StorefrontProduct }) {
  const navigate = useNavigate();
  const { addItem } = useCart();
  const { isWishlisted, toggleWishlist } = useCustomer();
  const [adding, setAdding] = useState(false);

  const primaryVariant =
    product.variants.find((v) => v.isDefault && v.inStock) ??
    product.variants.find((v) => v.inStock) ??
    product.variants[0];

  const primaryImage = product.images.find((i) => i.isPrimary) ?? product.images[0];
  const saved = isWishlisted(product.id);
  const hasMultipleVariants = product.variants.length > 1;

  const effectivePrice = primaryVariant ? getEffectiveVariantPrice(primaryVariant) : null;
  const compareAtPrice = primaryVariant ? getVariantCompareAtPrice(primaryVariant) : null;
  const discountPct = primaryVariant ? getVariantDiscountPercent(primaryVariant) : null;

  const handleWishlist = async () => {
    const res = await toggleWishlist(product.id, primaryVariant?.id ?? null);
    if (res === 'auth_required') {
      navigate(`/login?redirect=${encodeURIComponent(`/product/${product.slug}`)}`);
    }
  };

  const handlePrimaryAction = async () => {
    if (!primaryVariant || hasMultipleVariants) {
      navigate(`/product/${product.slug}`);
      return;
    }
    setAdding(true);
    try {
      await addItem(product, primaryVariant, 1);
    } finally {
      setAdding(false);
    }
  };

  return (
    <article className="group flex flex-col justify-between overflow-hidden rounded-card border border-line-subtle bg-surface-pearl transition-colors hover:border-line-strong">
      <div>
        <div className="relative aspect-[4/5] w-full overflow-hidden bg-surface-sand">
          <Link to={`/product/${product.slug}`} className="block h-full w-full">
            {primaryImage ? (
              <img
                src={resolveStorageMediaUrl(primaryImage.storageBucket, primaryImage.storagePath)}
                alt={primaryImage.altText || product.name}
                loading="lazy"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-surface-sand p-4 text-center">
                <span className="text-sm font-semibold tracking-widest text-ink-primary">
                  ANEXIA
                </span>
                <span className="mt-1 text-xs text-ink-secondary">{product.categoryName}</span>
              </div>
            )}
          </Link>

          <button
            type="button"
            aria-label={
              saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`
            }
            onClick={handleWishlist}
            className="absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full border border-line-subtle bg-surface-pearl text-ink-primary hover:bg-surface-sand"
          >
            <Heart
              className={`h-4 w-4 ${saved ? 'fill-brand-burgundy text-brand-burgundy' : ''}`}
            />
          </button>

          {discountPct !== null && (
            <span className="absolute left-2.5 top-2.5 rounded-btn bg-brand-burgundy px-2 py-0.5 text-[11px] font-medium text-ink-on-dark">
              {discountPct}% OFF
            </span>
          )}
        </div>

        <div className="p-4 pb-2">
          <p className="text-xs text-ink-secondary">{product.categoryName}</p>
          <Link
            to={`/product/${product.slug}`}
            className="mt-0.5 block text-sm font-semibold text-ink-primary hover:underline"
          >
            {product.name}
          </Link>
          {product.shortDescription && (
            <p className="mt-1 line-clamp-1 text-xs text-ink-secondary">
              {product.shortDescription}
            </p>
          )}

          {product.ratingAverage !== null && product.reviewCount > 0 && (
            <div className="mt-1.5 flex items-center gap-1 text-xs text-ink-secondary">
              <Star className="h-3.5 w-3.5 fill-ink-primary text-ink-primary" />
              <span className="font-medium text-ink-primary">{product.ratingAverage}</span>
              <span>({product.reviewCount})</span>
            </div>
          )}
        </div>
      </div>

      <div className="p-4 pt-2">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-sm font-semibold text-ink-primary">
            {effectivePrice !== null && primaryVariant
              ? formatMoney(effectivePrice, primaryVariant.currency)
              : 'Unavailable'}
          </span>
          {compareAtPrice !== null && primaryVariant && (
            <span className="text-xs text-ink-secondary line-through">
              {formatMoney(compareAtPrice, primaryVariant.currency)}
            </span>
          )}
        </div>
        {primaryVariant && (
          <p className="mt-0.5 text-xs text-ink-secondary">{primaryVariant.label}</p>
        )}

        <Button
          variant={primaryVariant?.inStock || hasMultipleVariants ? 'primary' : 'secondary'}
          className="mt-3 min-h-[38px] w-full px-3 text-xs"
          isLoading={adding}
          disabled={!primaryVariant || (!hasMultipleVariants && !primaryVariant.inStock)}
          onClick={handlePrimaryAction}
        >
          {hasMultipleVariants
            ? 'Choose Options'
            : primaryVariant?.inStock
              ? 'Add to Bag'
              : 'Out of Stock'}
        </Button>
      </div>
    </article>
  );
}
