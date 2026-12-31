import { useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { SlidersHorizontal, X } from 'lucide-react';
import { Button } from '@/components/Button';
import {
  getStorefrontTaxonomy,
  listStorefrontCatalogue,
  type CatalogueSortOption,
} from '@/services/storefrontService';
import { ProductCard } from '../components/ProductCard';

const PAGE_SIZE = 12;

export function ShopPage() {
  const { slug: routeSlug } = useParams<{ slug?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialQuery = searchParams.get('q') ?? '';
  const initialCategory = searchParams.get('category') ?? '';
  const initialBrand = searchParams.get('brand') ?? '';

  const { pathname } = useLocation();
  const isBrandRoute = pathname.startsWith('/brand/');
  const activeCategorySlug = !isBrandRoute && routeSlug ? routeSlug : initialCategory;
  const activeBrandSlug = isBrandRoute && routeSlug ? routeSlug : initialBrand;

  const [searchText, setSearchText] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [selectedOption, setSelectedOption] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [sortBy, setSortBy] = useState<CatalogueSortOption>('featured');
  const [page, setPage] = useState(1);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  useEffect(() => {
    setSearchText(initialQuery);
    setDebouncedQuery(initialQuery);
    setPage(1);
  }, [initialQuery, routeSlug]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setDebouncedQuery(searchText.trim());
    }, 250);
    return () => window.clearTimeout(id);
  }, [searchText]);

  const taxonomyQuery = useQuery({
    queryKey: ['storefront', 'taxonomy'],
    queryFn: getStorefrontTaxonomy,
  });

  const catalogueQuery = useQuery({
    queryKey: [
      'storefront',
      'listing',
      activeCategorySlug,
      activeBrandSlug,
      debouncedQuery,
      inStockOnly,
      selectedOption,
      minPrice,
      maxPrice,
      sortBy,
      page,
    ],
    queryFn: () =>
      listStorefrontCatalogue({
        categorySlug: activeCategorySlug || undefined,
        brandSlug: activeBrandSlug || undefined,
        search: debouncedQuery || undefined,
        inStockOnly,
        variantOption: selectedOption || undefined,
        minPrice: minPrice ? Number(minPrice) : undefined,
        maxPrice: maxPrice ? Number(maxPrice) : undefined,
        sort: sortBy,
        page,
        pageSize: PAGE_SIZE,
      }),
  });

  const categories = taxonomyQuery.data?.categories ?? [];
  const brands = taxonomyQuery.data?.brands ?? [];
  const currentCategory = categories.find((c) => c.slug === activeCategorySlug);
  const currentBrand = brands.find((b) => b.slug === activeBrandSlug);

  const items = catalogueQuery.data?.items ?? [];
  const totalCount = catalogueQuery.data?.totalCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const availableOptions = catalogueQuery.data?.availableOptions ?? [];
  const hasRatings = catalogueQuery.data?.hasRatings ?? false;

  const updateUrlSearch = (nextVal: string) => {
    setSearchText(nextVal);
    setPage(1);
    const next = new URLSearchParams(searchParams);
    if (nextVal.trim()) {
      next.set('q', nextVal.trim());
    } else {
      next.delete('q');
    }
    setSearchParams(next, { replace: true });
  };

  const resetFilters = () => {
    setInStockOnly(false);
    setSelectedOption('');
    setMinPrice('');
    setMaxPrice('');
    setSortBy('featured');
    setSearchText('');
    setDebouncedQuery('');
    setPage(1);
    setSearchParams({}, { replace: true });
  };

  const pageHeading = currentCategory
    ? currentCategory.name
    : currentBrand
      ? currentBrand.name
      : debouncedQuery
        ? `Search: "${debouncedQuery}"`
        : 'All ANEXIA Essentials';

  const pageDescription =
    currentCategory?.description ||
    currentBrand?.description ||
    'Active skincare, body care, lip essentials, and curated gift sets from ANEXIA.';

  const renderFilters = () => (
    <div className="space-y-4">
      <div>
        <label htmlFor="shop-search-input" className="block text-xs font-semibold">
          Search
        </label>
        <input
          id="shop-search-input"
          type="search"
          placeholder="Search products..."
          value={searchText}
          onChange={(e) => updateUrlSearch(e.target.value)}
          className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
        />
      </div>

      {!routeSlug && categories.length > 0 && (
        <div>
          <label htmlFor="shop-cat-filter" className="block text-xs font-semibold">
            Category
          </label>
          <select
            id="shop-cat-filter"
            value={activeCategorySlug}
            onChange={(e) => {
              const next = new URLSearchParams(searchParams);
              if (e.target.value) next.set('category', e.target.value);
              else next.delete('category');
              setSearchParams(next, { replace: true });
              setPage(1);
            }}
            className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>
                {c.parentId ? `↳ ${c.name}` : c.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor="shop-min-price" className="block text-xs font-semibold">
            Min INR
          </label>
          <input
            id="shop-min-price"
            type="number"
            min={0}
            value={minPrice}
            onChange={(e) => {
              setMinPrice(e.target.value);
              setPage(1);
            }}
            className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-2.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor="shop-max-price" className="block text-xs font-semibold">
            Max INR
          </label>
          <input
            id="shop-max-price"
            type="number"
            min={0}
            value={maxPrice}
            onChange={(e) => {
              setMaxPrice(e.target.value);
              setPage(1);
            }}
            className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-2.5 text-sm"
          />
        </div>
      </div>

      {availableOptions.length > 0 && (
        <div>
          <label htmlFor="shop-opt-filter" className="block text-xs font-semibold">
            Size / Variant
          </label>
          <select
            id="shop-opt-filter"
            value={selectedOption}
            onChange={(e) => {
              setSelectedOption(e.target.value);
              setPage(1);
            }}
            className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
          >
            <option value="">All Options</option>
            {availableOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      )}

      <label className="flex items-center gap-2 text-xs font-semibold text-ink-primary">
        <input
          type="checkbox"
          checked={inStockOnly}
          onChange={(e) => {
            setInStockOnly(e.target.checked);
            setPage(1);
          }}
          className="h-4 w-4 rounded border-line-strong"
        />
        In stock only
      </label>

      <Button variant="secondary" className="min-h-[38px] w-full text-xs" onClick={resetFilters}>
        Reset Filters
      </Button>
    </div>
  );

  return (
    <div>
      <div className="border-b border-line-subtle bg-surface-pearl py-8">
        <div className="mx-auto max-w-container px-4 sm:px-6 lg:px-8">
          <nav aria-label="Breadcrumb" className="text-xs text-ink-secondary">
            <Link to="/" className="hover:text-ink-primary">
              Home
            </Link>{' '}
            /{' '}
            <Link to="/shop" className="hover:text-ink-primary">
              Shop
            </Link>
            {(currentCategory || currentBrand) && (
              <>
                {' '}
                /{' '}
                <span className="font-medium text-ink-primary">
                  {currentCategory?.name ?? currentBrand?.name}
                </span>
              </>
            )}
          </nav>

          <div className="mt-3 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <h1 className="text-3xl font-semibold tracking-tight text-ink-primary">
                {pageHeading}
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-ink-secondary">{pageDescription}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-xs font-medium text-ink-secondary">
                {totalCount} {totalCount === 1 ? 'product' : 'products'}
              </p>
              <select
                aria-label="Sort products"
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as CatalogueSortOption);
                  setPage(1);
                }}
                className="h-9 rounded-btn border border-line-strong bg-surface-ivory px-3 text-xs font-medium text-ink-primary"
              >
                <option value="featured">Featured</option>
                <option value="newest">Newest</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                {hasRatings && <option value="best_rated">Best Rated</option>}
              </select>
              <Button
                variant="secondary"
                className="min-h-[36px] px-3 text-xs lg:hidden"
                onClick={() => setMobileFiltersOpen(true)}
              >
                <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" /> Filters
              </Button>
            </div>
          </div>
        </div>
      </div>

      <section className="mx-auto max-w-container px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-12">
          <aside className="hidden lg:col-span-3 lg:block">
            <div className="sticky top-24 rounded-card border border-line-subtle bg-surface-pearl p-5">
              <h2 className="mb-4 border-b border-line-subtle pb-2.5 text-base font-semibold text-ink-primary">
                Filter
              </h2>
              {renderFilters()}
            </div>
          </aside>

          <div className="lg:col-span-9">
            {catalogueQuery.isLoading ? (
              <p className="py-12 text-sm text-ink-secondary">Loading active catalogue...</p>
            ) : catalogueQuery.error ? (
              <div
                role="alert"
                className="rounded-card border border-status-error/30 bg-[#FBEBEC] p-5 text-sm text-status-error"
              >
                {catalogueQuery.error instanceof Error
                  ? catalogueQuery.error.message
                  : 'Unable to load products.'}
              </div>
            ) : items.length === 0 ? (
              <div className="rounded-card border border-line-subtle bg-surface-pearl p-8 text-center">
                <h2 className="text-xl font-semibold text-ink-primary">
                  No matching products found
                </h2>
                <p className="mt-2 text-sm text-ink-secondary">
                  Try clearing filters or check back after new items are published.
                </p>
                <Button variant="secondary" className="mt-5" onClick={resetFilters}>
                  Clear Filters
                </Button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4 sm:gap-5 md:grid-cols-3">
                  {items.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>

                {totalPages > 1 && (
                  <div className="mt-8 flex items-center justify-center gap-3">
                    <Button
                      variant="secondary"
                      className="min-h-[38px] px-4 text-xs"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <span className="text-xs font-medium text-ink-secondary">
                      Page {page} of {totalPages}
                    </span>
                    <Button
                      variant="secondary"
                      className="min-h-[38px] px-4 text-xs"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Next
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Mobile Filter Sheet */}
        {mobileFiltersOpen && (
          <div className="fixed inset-0 z-50 flex items-end bg-black/40 lg:hidden">
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Filter products"
              className="w-full rounded-t-drawer bg-surface-pearl p-6 shadow-overlay"
            >
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-semibold text-ink-primary">Filter Products</h2>
                <button
                  type="button"
                  aria-label="Close filters"
                  onClick={() => setMobileFiltersOpen(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-btn hover:bg-surface-sand"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {renderFilters()}
              <Button className="mt-4 w-full" onClick={() => setMobileFiltersOpen(false)}>
                Apply ({totalCount} results)
              </Button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
