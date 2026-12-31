import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Heart, Minus, Plus, Star, Trash2 } from 'lucide-react';
import { z } from 'zod';
import { Button } from '@/components/Button';
import { EditorialSectionHeader } from '@/components/LuxuryDivider';
import { formatMoney } from '@/lib/adminRules';
import {
  computeReviewSummary,
  getEffectiveVariantPrice,
  getVariantCompareAtPrice,
  getVariantDiscountPercent,
} from '@/lib/storefrontPricing';
import { reviewSubmissionSchema } from '@/lib/storefrontValidators';
import {
  deleteOwnPendingReview,
  getStorefrontProductBySlug,
  resolveStorageMediaUrl,
  submitCustomerReview,
} from '@/services/storefrontService';
import { ProductCard } from '../components/ProductCard';
import { useCart } from '../context/cartContextValue';
import { useCustomer } from '../context/customerContextValue';

type ReviewValues = z.output<typeof reviewSubmissionSchema>;

export function ProductDetailPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { addItem } = useCart();
  const { customer, isWishlisted, toggleWishlist, recordViewed } = useCustomer();

  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);

  const productQuery = useQuery({
    queryKey: ['storefront', 'product', slug],
    queryFn: () => getStorefrontProductBySlug(slug),
    enabled: Boolean(slug),
  });

  const product = productQuery.data?.product ?? null;
  const reviews = useMemo(() => productQuery.data?.reviews ?? [], [productQuery.data?.reviews]);
  const relatedProducts = productQuery.data?.relatedProducts ?? [];

  const approvedReviews = useMemo(
    () => reviews.filter((r) => r.moderationStatus === 'approved'),
    [reviews],
  );
  const ownPendingReview = useMemo(
    () =>
      customer
        ? reviews.find(
            (r) => r.customerId === customer.customerId && r.moderationStatus === 'pending',
          )
        : undefined,
    [customer, reviews],
  );
  const ratingSummary = useMemo(() => computeReviewSummary(reviews), [reviews]);

  useEffect(() => {
    if (product) {
      recordViewed(product.slug);
      const preferred =
        product.variants.find((v) => v.isDefault && v.inStock) ??
        product.variants.find((v) => v.inStock) ??
        product.variants[0];
      setSelectedVariantId(preferred?.id ?? '');
      setActiveImageIdx(0);
      setQuantity(1);
    }
  }, [product, recordViewed]);

  const selectedVariant =
    product?.variants.find((v) => v.id === selectedVariantId) ?? product?.variants[0] ?? null;

  // Prefer variant-linked gallery images if assigned, otherwise show product gallery
  const galleryImages = useMemo(() => {
    if (!product) return [];
    const variantSpecific = selectedVariant
      ? product.images.filter((img) => img.variantId === selectedVariant.id)
      : [];
    const sharedImages = product.images.filter((img) => img.variantId === null);
    return variantSpecific.length > 0 ? [...variantSpecific, ...sharedImages] : product.images;
  }, [product, selectedVariant]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(reviewSubmissionSchema),
    defaultValues: {
      rating: ownPendingReview?.rating ?? 5,
      title: ownPendingReview?.title ?? '',
      body: ownPendingReview?.body ?? '',
    },
  });

  useEffect(() => {
    if (ownPendingReview) {
      reset({
        rating: ownPendingReview.rating,
        title: ownPendingReview.title,
        body: ownPendingReview.body,
      });
    }
  }, [ownPendingReview, reset]);

  const reviewMutation = useMutation({
    mutationFn: (v: ReviewValues) => {
      if (!product) throw new Error('Product missing');
      return submitCustomerReview({
        productId: product.id,
        rating: v.rating,
        title: v.title,
        body: v.body,
      });
    },
    onSuccess: () => {
      setReviewNotice('Review submitted for moderation.');
      queryClient.invalidateQueries({ queryKey: ['storefront', 'product', slug] });
    },
    onError: (err) =>
      setReviewNotice(err instanceof Error ? err.message : 'Unable to submit review'),
  });

  const deleteReviewMutation = useMutation({
    mutationFn: (reviewId: string) => deleteOwnPendingReview(reviewId),
    onSuccess: () => {
      setReviewNotice('Pending review removed.');
      reset({ rating: 5, title: '', body: '' });
      queryClient.invalidateQueries({ queryKey: ['storefront', 'product', slug] });
    },
    onError: (err) =>
      setReviewNotice(err instanceof Error ? err.message : 'Unable to delete review'),
  });

  if (productQuery.isLoading) {
    return (
      <section className="mx-auto max-w-container px-4 py-16 text-sm text-ink-secondary sm:px-6 lg:px-10">
        Loading product details...
      </section>
    );
  }

  if (!product) {
    return (
      <section className="mx-auto max-w-container px-4 py-20 text-center sm:px-6 lg:px-10">
        <h1 className="font-display text-4xl text-ink-primary">Product not found</h1>
        <p className="mt-2 text-sm text-ink-secondary">
          This product may be archived or unavailable.
        </p>
        <div className="mt-6">
          <Link to="/shop">
            <Button variant="primary">Browse All Products</Button>
          </Link>
        </div>
      </section>
    );
  }

  const effectivePrice = selectedVariant ? getEffectiveVariantPrice(selectedVariant) : null;
  const compareAtPrice = selectedVariant ? getVariantCompareAtPrice(selectedVariant) : null;
  const discountPct = selectedVariant ? getVariantDiscountPercent(selectedVariant) : null;
  const currentImg = galleryImages[activeImageIdx] ?? galleryImages[0];
  const saved = isWishlisted(product.id);

  const handleAddToBag = async () => {
    if (!selectedVariant || !selectedVariant.inStock) return;
    setAdding(true);
    try {
      await addItem(product, selectedVariant, quantity);
    } finally {
      setAdding(false);
    }
  };

  const handleBuyNow = async () => {
    if (!selectedVariant || !selectedVariant.inStock) return;
    setAdding(true);
    try {
      await addItem(product, selectedVariant, quantity);
      navigate('/checkout');
    } finally {
      setAdding(false);
    }
  };

  const handleWishlist = async () => {
    const res = await toggleWishlist(product.id, selectedVariant?.id ?? null);
    if (res === 'auth_required') {
      navigate(`/login?redirect=${encodeURIComponent(`/product/${product.slug}`)}`);
    }
  };

  return (
    <section className="mx-auto max-w-container px-4 py-10 sm:px-6 lg:px-10">
      <nav
        aria-label="Breadcrumb"
        className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-secondary"
      >
        <Link to="/" className="hover:text-brand-burgundy">
          Home
        </Link>{' '}
        /{' '}
        <Link to="/shop" className="hover:text-brand-burgundy">
          Shop
        </Link>{' '}
        /{' '}
        {product.categorySlug && (
          <>
            <Link to={`/category/${product.categorySlug}`} className="hover:text-brand-burgundy">
              {product.categoryName}
            </Link>{' '}
            /{' '}
          </>
        )}
        <span className="text-brand-burgundy">{product.name}</span>
      </nav>

      <div className="mt-6 grid gap-8 lg:grid-cols-12">
        {/* Gallery */}
        <div className="space-y-3 lg:col-span-6">
          <div className="relative aspect-[4/5] overflow-hidden rounded-card border border-line-subtle bg-surface-pearl">
            {currentImg ? (
              <img
                src={resolveStorageMediaUrl(currentImg.storageBucket, currentImg.storagePath)}
                alt={currentImg.altText || product.name}
                fetchPriority="high"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-surface-sand p-8 text-center">
                <span className="text-xl font-semibold tracking-widest text-ink-primary">
                  ANEXIA
                </span>
                <span className="mt-2 text-xs text-ink-secondary">{product.name}</span>
              </div>
            )}

            {galleryImages.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Previous image"
                  onClick={() =>
                    setActiveImageIdx((i) => (i - 1 + galleryImages.length) % galleryImages.length)
                  }
                  className="absolute left-3 top-1/2 z-[2] flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-line-subtle bg-surface-pearl/92 shadow-soft backdrop-blur-sm transition-colors hover:border-brand-champagne hover:bg-surface-pearl"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  aria-label="Next image"
                  onClick={() => setActiveImageIdx((i) => (i + 1) % galleryImages.length)}
                  className="absolute right-3 top-1/2 z-[2] flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-line-subtle bg-surface-pearl/92 shadow-soft backdrop-blur-sm transition-colors hover:border-brand-champagne hover:bg-surface-pearl"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </>
            )}
          </div>

          {galleryImages.length > 1 && (
            <div className="flex gap-3 overflow-x-auto pb-1">
              {galleryImages.map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  aria-label={`View image ${idx + 1}`}
                  onClick={() => setActiveImageIdx(idx)}
                  className={`h-20 w-16 shrink-0 overflow-hidden rounded border transition-all ${
                    idx === activeImageIdx
                      ? 'border-brand-burgundy ring-2 ring-brand-champagne/40'
                      : 'border-line-subtle opacity-75 hover:opacity-100'
                  }`}
                >
                  <img
                    src={resolveStorageMediaUrl(img.storageBucket, img.storagePath)}
                    alt={img.altText || product.name}
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Product Info */}
        <div className="space-y-5 lg:col-span-6">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-ink-secondary">
              {product.brandName} · {product.categoryName}
            </p>
            <h1 className="mt-1.5 text-3xl font-semibold leading-tight text-ink-primary sm:text-4xl">
              {product.name}
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
              {product.shortDescription}
            </p>

            {ratingSummary.average !== null && ratingSummary.count > 0 && (
              <div className="mt-3 flex items-center gap-1.5 text-xs">
                <Star className="h-4 w-4 fill-brand-champagne text-brand-champagne" />
                <span className="font-semibold">{ratingSummary.average}</span>
                <span className="text-ink-secondary">
                  ({ratingSummary.count} approved {ratingSummary.count === 1 ? 'review' : 'reviews'}
                  )
                </span>
              </div>
            )}
          </div>

          {/* Price Block */}
          <div className="rounded-card border border-brand-champagne/40 bg-surface-pearl p-5 shadow-card">
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="font-display text-3xl font-semibold text-brand-burgundy">
                {effectivePrice !== null && selectedVariant
                  ? formatMoney(effectivePrice, selectedVariant.currency)
                  : 'Unavailable'}
              </span>
              {compareAtPrice !== null && selectedVariant && (
                <span className="text-sm text-ink-secondary line-through">
                  MRP {formatMoney(compareAtPrice, selectedVariant.currency)}
                </span>
              )}
              {discountPct !== null && (
                <span className="rounded-btn bg-brand-burgundy px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-on-dark">
                  Save {discountPct}%
                </span>
              )}
            </div>
            {selectedVariant && (
              <p className="mt-2 text-xs text-ink-secondary">
                SKU: <code>{selectedVariant.sku}</code> ·{' '}
                <span
                  className={
                    selectedVariant.inStock
                      ? 'font-medium text-status-success'
                      : 'text-status-error'
                  }
                >
                  {selectedVariant.inStock
                    ? selectedVariant.stockStatus === 'low_stock'
                      ? 'Low stock — order soon'
                      : 'In stock'
                    : 'Currently out of stock'}
                </span>
              </p>
            )}
          </div>

          {/* Variant Selection */}
          {product.variants.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-secondary">
                Select Option
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {product.variants.map((v) => {
                  const isSelected = v.id === selectedVariant?.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setSelectedVariantId(v.id);
                        setActiveImageIdx(0);
                        setQuantity(1);
                      }}
                      className={`min-h-[44px] rounded-btn border px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] transition-all ${
                        isSelected
                          ? 'border-brand-burgundy bg-brand-burgundy text-ink-on-dark shadow-soft'
                          : 'border-line-strong bg-surface-pearl text-ink-primary hover:border-brand-champagne hover:bg-surface-sand/60'
                      } ${!v.inStock ? 'opacity-65' : ''}`}
                    >
                      {v.label}
                      {!v.inStock ? ' (Out of stock)' : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Purchase Controls */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex h-12 items-center rounded-btn border border-line-strong bg-surface-pearl">
              <button
                type="button"
                aria-label="Decrease quantity"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="flex h-12 w-11 items-center justify-center transition-colors hover:bg-surface-sand"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="px-4 text-sm font-semibold">{quantity}</span>
              <button
                type="button"
                aria-label="Increase quantity"
                disabled={
                  !selectedVariant?.inStock || quantity >= (selectedVariant?.maxOrderable ?? 1)
                }
                onClick={() =>
                  setQuantity((q) => Math.min(selectedVariant?.maxOrderable ?? 1, q + 1))
                }
                className="flex h-12 w-11 items-center justify-center transition-colors hover:bg-surface-sand disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <Button
              variant="primary"
              className="min-h-[48px] flex-1 text-xs uppercase tracking-[0.14em]"
              isLoading={adding}
              disabled={!selectedVariant || !selectedVariant.inStock}
              onClick={handleAddToBag}
            >
              {selectedVariant?.inStock ? 'Add to Bag' : 'Out of Stock'}
            </Button>

            <Button
              variant="champagne"
              className="min-h-[48px] px-5 text-xs uppercase tracking-[0.14em]"
              isLoading={adding}
              disabled={!selectedVariant || !selectedVariant.inStock}
              onClick={handleBuyNow}
            >
              Buy Now
            </Button>

            <Button
              variant="secondary"
              aria-label={saved ? 'Remove from wishlist' : 'Save to wishlist'}
              className="min-h-[48px] px-4"
              onClick={handleWishlist}
            >
              <Heart
                className={`h-4 w-4 ${saved ? 'fill-brand-burgundy text-brand-burgundy' : ''}`}
              />
            </Button>
          </div>

          {/* Formulation Details */}
          <div className="space-y-4 rounded-card border border-line-subtle bg-surface-pearl/70 p-5 text-sm leading-relaxed">
            {product.description && (
              <div>
                <h2 className="font-display text-2xl text-brand-burgundy-deep">Overview</h2>
                <p className="mt-1.5 text-ink-secondary">{product.description}</p>
              </div>
            )}
            {product.ingredientsFull && (
              <div className="border-t border-line-subtle pt-3.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-burgundy">
                  Full Ingredients
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                  {product.ingredientsFull}
                </p>
              </div>
            )}
            {product.directionsForUse && (
              <div className="border-t border-line-subtle pt-3.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-burgundy">
                  Directions for Use
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                  {product.directionsForUse}
                </p>
              </div>
            )}
            {(product.skinTypeNotes || product.intendedUse) && (
              <div className="border-t border-line-subtle pt-3.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-burgundy">
                  Suitability &amp; Intended Use
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                  {[product.intendedUse, product.skinTypeNotes].filter(Boolean).join(' · ')}
                </p>
              </div>
            )}
            {(product.warnings || product.storageInstructions) && (
              <div className="border-t border-line-subtle pt-3.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-burgundy">
                  Warnings &amp; Storage
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                  {[product.warnings, product.storageInstructions].filter(Boolean).join(' · ')}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Reviews Section */}
      <section className="mt-16 border-t border-line-subtle pt-12">
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <h2 className="font-display text-3xl text-ink-primary">Customer Reviews</h2>
            <p className="mt-1 text-xs text-ink-secondary">
              Only moderated, approved customer reviews appear publicly. Verified Purchase status is
              derived automatically from delivered orders.
            </p>

            {reviewNotice && (
              <p
                role="status"
                className="mt-3 rounded-btn bg-surface-sand p-3 text-xs text-ink-primary"
              >
                {reviewNotice}
              </p>
            )}

            {!customer ? (
              <div className="mt-5 rounded-card border border-line-subtle bg-surface-pearl p-5">
                <p className="text-xs text-ink-secondary">
                  Sign in with your ANEXIA customer account to submit a review.
                </p>
                <Link
                  to={`/login?redirect=${encodeURIComponent(`/product/${product.slug}`)}`}
                  className="mt-3 inline-block text-xs font-semibold text-brand-burgundy hover:underline"
                >
                  Sign In to Review
                </Link>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit((v) => reviewMutation.mutate(v))}
                className="mt-5 space-y-3 rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft"
                noValidate
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-sm">
                    {ownPendingReview ? 'Edit Your Pending Review' : 'Write a Review'}
                  </h3>
                  {ownPendingReview && (
                    <button
                      type="button"
                      onClick={() => deleteReviewMutation.mutate(ownPendingReview.id)}
                      className="inline-flex items-center gap-1 text-xs text-status-error hover:underline"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Withdraw
                    </button>
                  )}
                </div>
                <div>
                  <label htmlFor="rev-rating" className="block text-xs font-semibold">
                    Rating
                  </label>
                  <select
                    id="rev-rating"
                    {...register('rating')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  >
                    <option value={5}>5 — Excellent</option>
                    <option value={4}>4 — Very Good</option>
                    <option value={3}>3 — Good</option>
                    <option value={2}>2 — Fair</option>
                    <option value={1}>1 — Poor</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="rev-title" className="block text-xs font-semibold">
                    Title (optional)
                  </label>
                  <input
                    id="rev-title"
                    {...register('title')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="rev-body" className="block text-xs font-semibold">
                    Your Review *
                  </label>
                  <textarea
                    id="rev-body"
                    rows={3}
                    {...register('body')}
                    className="mt-1 w-full rounded-btn border border-line-strong bg-surface-ivory p-3 text-sm"
                  />
                  {errors.body && (
                    <p className="mt-1 text-xs text-status-error">{errors.body.message}</p>
                  )}
                </div>
                <Button type="submit" isLoading={reviewMutation.isPending}>
                  {ownPendingReview ? 'Update Pending Review' : 'Submit for Moderation'}
                </Button>
              </form>
            )}
          </div>

          <div className="space-y-4 lg:col-span-7">
            {ownPendingReview && (
              <div className="rounded-card border border-status-warning/40 bg-[#F9EFE0] p-4 text-xs">
                <p className="font-semibold">Your Review (Pending Moderation)</p>
                <p className="mt-1">{ownPendingReview.body}</p>
              </div>
            )}

            {approvedReviews.length === 0 ? (
              <p className="text-sm text-ink-secondary">
                No approved reviews for this product yet.
              </p>
            ) : (
              approvedReviews.map((rev) => (
                <article
                  key={rev.id}
                  className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1 text-brand-champagne">
                      {Array.from({ length: rev.rating }).map((_, idx) => (
                        <Star key={idx} className="h-3.5 w-3.5 fill-current" />
                      ))}
                    </div>
                    <span className="text-[11px] text-ink-secondary">
                      {new Date(rev.createdAt).toLocaleDateString('en-IN')}
                    </span>
                  </div>
                  {rev.title && <h3 className="mt-2 font-semibold text-sm">{rev.title}</h3>}
                  <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{rev.body}</p>
                  <p className="mt-2 text-[11px] font-semibold">
                    {rev.authorName}
                    {rev.isVerifiedPurchase ? ' · Verified Purchase' : ''}
                  </p>
                </article>
              ))
            )}
          </div>
        </div>
      </section>

      {relatedProducts.length > 0 && (
        <section className="mt-16 border-t border-line-subtle pt-12">
          <EditorialSectionHeader eyebrow="Pair With" title="Related Essentials" align="left" />
          <div className="mt-6 grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-4">
            {relatedProducts.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </section>
  );
}
