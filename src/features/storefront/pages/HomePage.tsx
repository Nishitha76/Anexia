import { useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight, Star, Tag } from 'lucide-react';
import { Button } from '@/components/Button';
import { EditorialSectionHeader } from '@/components/LuxuryDivider';
import { formatMoney } from '@/lib/adminRules';
import { isBannerInWindow } from '@/lib/storefrontPricing';
import { getStorefrontOverview, resolveStorageMediaUrl } from '@/services/storefrontService';
import { ProductCard } from '../components/ProductCard';
import { useCustomer } from '../context/customerContextValue';

export function HomePage() {
  const { recentlyViewedSlugs } = useCustomer();
  const showcaseRef = useRef<HTMLDivElement | null>(null);

  const overviewQuery = useQuery({
    queryKey: ['storefront', 'overview'],
    queryFn: getStorefrontOverview,
  });

  const data = overviewQuery.data;
  const categories = (data?.categories ?? []).filter((c) => !c.parentId);
  const featuredProducts = data?.featuredProducts ?? [];
  const heroSpotlightProducts = featuredProducts.filter((p) => p.images.length > 0).slice(0, 3);
  const activeBanners = (data?.banners ?? []).filter((b) => isBannerInWindow(b));
  const heroBanner = activeBanners.find((b) => b.slot === 'hero');
  const storyBanner = activeBanners.find((b) => b.slot === 'editorial_story');
  const ingredientBanner = activeBanners.find((b) => b.slot === 'ingredient_spotlight');
  const publicCoupons = data?.publicCoupons ?? [];
  const approvedReviews = data?.approvedReviews ?? [];
  const journalPosts = data?.journalPosts ?? [];

  const recentlyViewed = recentlyViewedSlugs
    .map((slug) => featuredProducts.find((p) => p.slug === slug))
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .slice(0, 4);

  const scrollShowcase = (direction: 'prev' | 'next') => {
    const el = showcaseRef.current;
    if (!el) return;
    const distance = Math.max(el.clientWidth * 0.78, 320);
    el.scrollBy({
      left: direction === 'next' ? distance : -distance,
      behavior: 'smooth',
    });
  };

  return (
    <div>
      {/* 1. Simple Hero */}
      <section className="border-b border-line-subtle bg-surface-pearl py-12 md:py-16">
        <div className="mx-auto grid max-w-container gap-8 px-4 sm:px-6 md:grid-cols-12 md:items-center lg:px-8">
          <div className="min-w-0 space-y-4 md:col-span-6">
            <p className="text-xs font-medium uppercase tracking-wider text-ink-secondary">
              ANEXIA Skincare &amp; Beauty · India
            </p>
            <h1 className="text-3xl font-semibold leading-tight tracking-tight text-ink-primary sm:text-4xl lg:text-5xl">
              {heroBanner?.title || 'Thoughtful Skincare, Timeless You.'}
            </h1>
            <p className="max-w-lg text-sm leading-relaxed text-ink-secondary sm:text-base">
              {heroBanner?.subtitle ||
                'Simple, transparent skincare and beauty essentials with full ingredient clarity and verified stock.'}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link to={heroBanner?.ctaUrl || '/shop'}>
                <Button variant="primary">{heroBanner?.ctaLabel || 'Shop Now'}</Button>
              </Link>
              <Link to="/routines">
                <Button variant="secondary">Explore Routines</Button>
              </Link>
            </div>
          </div>

          <div className="min-w-0 md:col-span-6">
            {heroBanner?.imageStoragePath ? (
              <div className="overflow-hidden rounded-card border border-line-subtle bg-surface-sand">
                <img
                  src={resolveStorageMediaUrl('content-media', heroBanner.imageStoragePath)}
                  alt={heroBanner.imageAlt || heroBanner.title}
                  fetchPriority="high"
                  className="aspect-[4/3] w-full object-cover"
                />
              </div>
            ) : heroSpotlightProducts.length > 0 ? (
              <div className="grid grid-cols-2 gap-3">
                {heroSpotlightProducts.slice(0, 2).map((item, index) => {
                  const img = item.images[0];
                  return (
                    <Link
                      key={item.id}
                      to={`/product/${item.slug}`}
                      className="overflow-hidden rounded-card border border-line-subtle bg-surface-pearl hover:border-line-strong"
                    >
                      <img
                        src={resolveStorageMediaUrl(img.storageBucket, img.storagePath)}
                        alt={img.altText || item.name}
                        fetchPriority={index === 0 ? 'high' : 'auto'}
                        className="aspect-[4/5] w-full object-cover"
                      />
                      <div className="border-t border-line-subtle px-3 py-2">
                        <p className="truncate text-xs font-medium text-ink-primary">{item.name}</p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-card border border-line-subtle bg-surface-sand px-6 py-14 text-center">
                <p className="text-2xl font-semibold tracking-[0.2em] text-ink-primary">ANEXIA</p>
                <p className="mt-2 text-xs uppercase tracking-wider text-ink-secondary">
                  Face · Body · Lip · Gift Sets
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. Active Store Offers */}
      {publicCoupons.length > 0 && (
        <section className="border-b border-line-subtle bg-surface-sand py-4">
          <div className="mx-auto flex max-w-container flex-wrap items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink-primary">
              <Tag className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Active Offers</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {publicCoupons.map((c) => (
                <div
                  key={c.id}
                  className="inline-flex items-center gap-1.5 rounded-btn border border-line-subtle bg-surface-pearl px-3 py-1 text-xs"
                >
                  <strong className="font-mono text-ink-primary">{c.code}</strong> —{' '}
                  <span className="text-ink-secondary">{c.title}</span>
                  {c.minOrderAmount > 0 && (
                    <span className="text-ink-secondary">
                      (min. {formatMoney(c.minOrderAmount, c.currency)})
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 3. Featured Products */}
      <section className="mx-auto max-w-container px-4 py-12 sm:px-6 lg:px-8">
        <EditorialSectionHeader
          title="Featured Essentials"
          align="left"
          action={
            <Link
              to="/shop"
              className="inline-flex items-center gap-1 text-xs font-medium text-ink-primary hover:underline"
            >
              View All <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
        />

        {overviewQuery.isLoading ? (
          <p className="mt-8 text-sm text-ink-secondary">Loading active collection...</p>
        ) : overviewQuery.error ? (
          <div
            role="alert"
            className="mt-6 rounded-card border border-status-error/30 bg-[#FBEBEC] p-4 text-sm text-status-error"
          >
            {overviewQuery.error instanceof Error
              ? overviewQuery.error.message
              : 'Unable to load storefront catalogue.'}
          </div>
        ) : featuredProducts.length === 0 ? (
          <div className="mt-8 rounded-card border border-line-subtle bg-surface-pearl p-8 text-center">
            <h3 className="text-xl font-semibold text-ink-primary">Collection Launches Soon</h3>
            <p className="mt-2 text-sm text-ink-secondary">
              No active products have been published in the store yet. Once added in the Admin
              Catalogue, products will appear here automatically.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Link to="/routines">
                <Button variant="secondary">Read Ritual Guides</Button>
              </Link>
              <Link to="/quiz">
                <Button variant="primary">Take Skin Discovery Quiz</Button>
              </Link>
            </div>
          </div>
        ) : (
          <div className="relative mt-8">
            {featuredProducts.length > 4 && (
              <>
                <button
                  type="button"
                  aria-label="Scroll featured products left"
                  onClick={() => scrollShowcase('prev')}
                  className="absolute -left-3 top-[40%] z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-line-subtle bg-surface-pearl text-ink-primary shadow-card hover:bg-surface-sand lg:flex"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Scroll featured products right"
                  onClick={() => scrollShowcase('next')}
                  className="absolute -right-3 top-[40%] z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-line-subtle bg-surface-pearl text-ink-primary shadow-card hover:bg-surface-sand lg:flex"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </>
            )}

            <div
              ref={showcaseRef}
              className="grid grid-cols-2 gap-4 sm:gap-5 md:grid-cols-3 lg:grid-flow-col lg:auto-cols-[calc(25%-0.95rem)] lg:grid-cols-none lg:overflow-x-auto lg:scroll-smooth lg:pb-2 lg:no-scrollbar lg:snap-x lg:snap-mandatory"
            >
              {featuredProducts.slice(0, 8).map((product) => (
                <div key={product.id} className="lg:snap-start">
                  <ProductCard product={product} />
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 4. Categories */}
      {categories.length > 0 && (
        <section className="border-t border-line-subtle bg-surface-pearl py-12">
          <div className="mx-auto max-w-container px-4 sm:px-6 lg:px-8">
            <EditorialSectionHeader
              title="Shop by Category"
              align="left"
              action={
                <Link
                  to="/shop"
                  className="inline-flex items-center gap-1 text-xs font-medium text-ink-primary hover:underline"
                >
                  Shop All <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            />

            <div className="mt-6 grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4">
              {categories.map((cat) => {
                const matchingProduct = featuredProducts.find(
                  (p) =>
                    (p.parentCategoryId === cat.id ||
                      p.categoryId === cat.id ||
                      p.categorySlug === cat.slug) &&
                    p.images.length > 0,
                );
                const previewImg =
                  matchingProduct?.images.find((i) => i.isPrimary) ?? matchingProduct?.images[0];

                return (
                  <Link
                    key={cat.id}
                    to={`/category/${cat.slug}`}
                    className="group flex flex-col justify-between overflow-hidden rounded-card border border-line-subtle bg-surface-pearl transition-colors hover:border-line-strong"
                  >
                    <div>
                      {cat.imageStoragePath ? (
                        <div className="aspect-[4/3] overflow-hidden bg-surface-sand">
                          <img
                            src={resolveStorageMediaUrl('content-media', cat.imageStoragePath)}
                            alt={cat.name}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        </div>
                      ) : previewImg ? (
                        <div className="aspect-[4/3] overflow-hidden bg-surface-sand">
                          <img
                            src={resolveStorageMediaUrl(
                              previewImg.storageBucket,
                              previewImg.storagePath,
                            )}
                            alt={previewImg.altText || cat.name}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        </div>
                      ) : (
                        <div className="flex aspect-[4/3] items-center justify-center bg-surface-sand p-4 text-center">
                          <span className="text-sm font-medium text-ink-secondary">{cat.name}</span>
                        </div>
                      )}

                      <div className="p-4">
                        <h3 className="text-base font-semibold text-ink-primary">{cat.name}</h3>
                        {cat.description && (
                          <p className="mt-1 line-clamp-2 text-xs text-ink-secondary">
                            {cat.description}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 border-t border-line-subtle px-4 py-2.5 text-xs font-medium text-ink-primary">
                      Browse {cat.name} <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* 5. Philosophy & Ritual Spotlight */}
      <section className="border-t border-line-subtle bg-surface-ivory py-12">
        <div className="mx-auto grid max-w-container gap-8 px-4 sm:px-6 md:grid-cols-12 md:items-center lg:px-8">
          <div className="space-y-4 md:col-span-6">
            <p className="text-xs font-medium uppercase tracking-wider text-ink-secondary">
              Our Approach
            </p>
            <h2 className="text-2xl font-semibold tracking-tight text-ink-primary sm:text-3xl">
              {storyBanner?.title || 'The ANEXIA Philosophy'}
            </h2>
            <p className="max-w-lg text-sm leading-relaxed text-ink-secondary">
              {storyBanner?.subtitle ||
                'Every ANEXIA formula pairs straightforward routines with full ingredient clarity, directions for use, suitability notes, and batch storage standards.'}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link to={storyBanner?.ctaUrl || '/ingredients'}>
                <Button variant="primary">{storyBanner?.ctaLabel || 'Discover Ingredients'}</Button>
              </Link>
              <Link to="/quiz">
                <Button variant="secondary">Skincare Discovery Quiz</Button>
              </Link>
            </div>
          </div>

          <div className="md:col-span-6">
            {storyBanner?.imageStoragePath ? (
              <div className="overflow-hidden rounded-card border border-line-subtle bg-surface-pearl">
                <img
                  src={resolveStorageMediaUrl('content-media', storyBanner.imageStoragePath)}
                  alt={storyBanner.imageAlt || storyBanner.title}
                  className="aspect-[16/10] w-full object-cover"
                />
              </div>
            ) : ingredientBanner ? (
              <div className="rounded-card border border-line-subtle bg-surface-pearl p-6">
                <p className="text-xs font-medium uppercase tracking-wider text-ink-secondary">
                  Ingredient Spotlight
                </p>
                <h3 className="mt-2 text-xl font-semibold text-ink-primary">
                  {ingredientBanner.title}
                </h3>
                <p className="mt-2 text-sm text-ink-secondary">{ingredientBanner.subtitle}</p>
                {ingredientBanner.ctaUrl && (
                  <Link
                    to={ingredientBanner.ctaUrl}
                    className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-ink-primary hover:underline"
                  >
                    {ingredientBanner.ctaLabel || 'Learn more'}{' '}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            ) : (
              <div className="rounded-card border border-line-subtle bg-surface-pearl p-6">
                <p className="text-xs font-medium uppercase tracking-wider text-ink-secondary">
                  Ritual Guidance
                </p>
                <h3 className="mt-2 text-xl font-semibold text-ink-primary">
                  Build a calm morning &amp; evening routine
                </h3>
                <p className="mt-2 text-sm text-ink-secondary">
                  Compare cleansers, targeted serums, and moisturizers matched to your routine
                  priorities.
                </p>
                <Link
                  to="/routines"
                  className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-ink-primary hover:underline"
                >
                  Explore Routine Guides <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 6. Approved Customer Reviews */}
      {approvedReviews.length > 0 && (
        <section className="border-t border-line-subtle bg-surface-pearl py-12">
          <div className="mx-auto max-w-container px-4 sm:px-6 lg:px-8">
            <EditorialSectionHeader title="Verified Reviews" align="left" />
            <div className="mt-6 grid gap-5 md:grid-cols-3">
              {approvedReviews.slice(0, 3).map((rev) => (
                <article
                  key={rev.id}
                  className="flex flex-col justify-between rounded-card border border-line-subtle bg-surface-pearl p-5"
                >
                  <div>
                    <div className="flex items-center gap-1 text-ink-primary">
                      {Array.from({ length: rev.rating }).map((_, idx) => (
                        <Star key={idx} className="h-3.5 w-3.5 fill-current" />
                      ))}
                    </div>
                    {rev.title && (
                      <h3 className="mt-2 text-base font-semibold text-ink-primary">{rev.title}</h3>
                    )}
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">{rev.body}</p>
                  </div>
                  <div className="mt-4 border-t border-line-subtle pt-3">
                    <p className="text-xs font-medium text-ink-primary">
                      {rev.authorName}
                      {rev.isVerifiedPurchase ? ' · Verified Buyer' : ''}
                    </p>
                    {rev.productSlug && rev.productName && (
                      <Link
                        to={`/product/${rev.productSlug}`}
                        className="mt-0.5 inline-block text-xs text-ink-secondary hover:text-ink-primary hover:underline"
                      >
                        {rev.productName}
                      </Link>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 7. Published Journal Posts */}
      {journalPosts.length > 0 && (
        <section className="border-t border-line-subtle bg-surface-ivory py-12">
          <div className="mx-auto max-w-container px-4 sm:px-6 lg:px-8">
            <EditorialSectionHeader
              title="From the Journal"
              align="left"
              action={
                <Link
                  to="/journal"
                  className="inline-flex items-center gap-1 text-xs font-medium text-ink-primary hover:underline"
                >
                  All Articles <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            />
            <div className="mt-6 grid gap-5 md:grid-cols-3">
              {journalPosts.slice(0, 3).map((post) => (
                <article
                  key={post.id}
                  className="flex flex-col justify-between overflow-hidden rounded-card border border-line-subtle bg-surface-pearl"
                >
                  <div>
                    {post.coverImagePath && (
                      <div className="aspect-[16/9] overflow-hidden bg-surface-sand">
                        <img
                          src={resolveStorageMediaUrl('content-media', post.coverImagePath)}
                          alt={post.coverImageAlt || post.title}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      </div>
                    )}
                    <div className="p-5 pb-0">
                      <p className="text-xs font-medium text-ink-secondary">{post.categoryLabel}</p>
                      <h3 className="mt-1.5 text-lg font-semibold text-ink-primary">
                        {post.title}
                      </h3>
                      <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-ink-secondary">
                        {post.excerpt}
                      </p>
                    </div>
                  </div>
                  <Link
                    to="/journal"
                    className="mt-4 inline-flex items-center gap-1 px-5 pb-5 text-xs font-medium text-ink-primary hover:underline"
                  >
                    Read Article <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 8. Recently Viewed */}
      {recentlyViewed.length > 0 && (
        <section className="border-t border-line-subtle bg-surface-pearl py-12">
          <div className="mx-auto max-w-container px-4 sm:px-6 lg:px-8">
            <EditorialSectionHeader title="Recently Viewed" align="left" />
            <div className="mt-6 grid grid-cols-2 gap-4 sm:gap-5 md:grid-cols-4">
              {recentlyViewed.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
