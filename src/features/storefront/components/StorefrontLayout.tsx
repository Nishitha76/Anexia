import { useEffect, useState, type FormEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Heart, Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import { BrandWordmark } from '@/components/BrandWordmark';
import { formatMoney } from '@/lib/adminRules';
import { getEffectiveVariantPrice, isBannerInWindow } from '@/lib/storefrontPricing';
import {
  getStorefrontOverview,
  listStorefrontCatalogue,
  resolveStorageMediaUrl,
} from '@/services/storefrontService';
import { useCart } from '../context/cartContextValue';
import { useCustomer } from '../context/customerContextValue';
import { CartDrawer } from './CartDrawer';

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-[40px] items-center text-sm font-medium transition-colors duration-fast ${
    isActive
      ? 'text-ink-primary underline decoration-ink-primary decoration-2 underline-offset-8'
      : 'text-ink-secondary hover:text-ink-primary'
  }`;

export function StorefrontLayout() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { totalCount, openDrawer } = useCart();
  const { wishlistIds, customer } = useCustomer();

  const [megaOpen, setMegaOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    setMegaOpen(false);
    setMobileMenuOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
    return () => window.clearTimeout(id);
  }, [searchInput]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMegaOpen(false);
        setSearchOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const overviewQuery = useQuery({
    queryKey: ['storefront', 'overview'],
    queryFn: getStorefrontOverview,
  });

  const liveSearchQuery = useQuery({
    queryKey: ['storefront', 'quick-search', debouncedSearch],
    queryFn: () => listStorefrontCatalogue({ search: debouncedSearch, page: 1, pageSize: 5 }),
    enabled: searchOpen && debouncedSearch.length >= 2,
  });

  const categories = overviewQuery.data?.categories ?? [];
  const parentCategories = categories.filter((c) => !c.parentId);
  const brands = overviewQuery.data?.brands ?? [];

  const announcement = (overviewQuery.data?.banners ?? []).find(
    (b) => b.slot === 'announcement' && isBannerInWindow(b),
  );

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    setSearchOpen(false);
    navigate(q ? `/search?q=${encodeURIComponent(q)}` : '/shop');
  };

  return (
    <div className="flex min-h-screen flex-col bg-surface-ivory text-ink-primary">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-btn focus:bg-brand-burgundy focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ink-on-dark"
      >
        Skip to main content
      </a>

      {announcement && (
        <div className="border-b border-line-subtle bg-brand-burgundy px-4 py-2 text-center text-xs font-medium text-ink-on-dark">
          {announcement.ctaUrl ? (
            <Link to={announcement.ctaUrl} className="hover:underline">
              {announcement.title}
            </Link>
          ) : (
            <span>{announcement.title}</span>
          )}
        </div>
      )}

      <header className="sticky top-0 z-30 border-b border-line-subtle bg-surface-pearl">
        <div className="mx-auto flex h-16 max-w-container items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 lg:hidden">
            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="flex h-10 w-10 items-center justify-center rounded-btn text-ink-primary hover:bg-surface-sand"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>

          <Link to="/" aria-label="ANEXIA Home" className="shrink-0 py-1">
            <BrandWordmark responsive />
          </Link>

          <nav
            aria-label="Primary storefront navigation"
            className="hidden items-center gap-6 lg:flex"
          >
            <NavLink to="/" end className={linkClass}>
              Home
            </NavLink>
            <div className="relative">
              <button
                type="button"
                aria-expanded={megaOpen}
                onClick={() => setMegaOpen((v) => !v)}
                className={`flex min-h-[40px] items-center gap-1 text-sm font-medium transition-colors duration-fast ${
                  megaOpen
                    ? 'text-ink-primary underline decoration-ink-primary decoration-2 underline-offset-8'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                Shop{' '}
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-fast ${megaOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
            </div>
            <NavLink to="/shop" className={linkClass}>
              All Products
            </NavLink>
            <NavLink to="/routines" className={linkClass}>
              Routines
            </NavLink>
            <NavLink to="/ingredients" className={linkClass}>
              Ingredients
            </NavLink>
            <NavLink to="/journal" className={linkClass}>
              Journal
            </NavLink>
            <NavLink to="/contact" className={linkClass}>
              Contact
            </NavLink>
          </nav>

          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Search ANEXIA catalogue"
              aria-expanded={searchOpen}
              onClick={() => setSearchOpen((v) => !v)}
              className="flex h-10 w-10 items-center justify-center rounded-btn text-ink-primary hover:bg-surface-sand"
            >
              <Search className="h-[18px] w-[18px]" />
            </button>

            <Link
              to="/wishlist"
              aria-label={`Wishlist (${wishlistIds.length} saved)`}
              className="relative flex h-10 w-10 items-center justify-center rounded-btn text-ink-primary hover:bg-surface-sand"
            >
              <Heart className="h-[18px] w-[18px]" />
              {wishlistIds.length > 0 && (
                <span className="absolute right-0.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand-burgundy px-1 text-[10px] font-semibold text-ink-on-dark">
                  {wishlistIds.length}
                </span>
              )}
            </Link>

            <Link
              to={customer ? '/account' : '/login'}
              aria-label={customer ? `Account (${customer.fullName})` : 'Sign In'}
              className="flex h-10 w-10 items-center justify-center rounded-btn text-ink-primary hover:bg-surface-sand"
            >
              <User className="h-[18px] w-[18px]" />
            </Link>

            <button
              type="button"
              aria-label={`Open shopping bag (${totalCount} items)`}
              onClick={openDrawer}
              className="relative flex h-10 w-10 items-center justify-center rounded-btn text-ink-primary hover:bg-surface-sand"
            >
              <ShoppingBag className="h-[18px] w-[18px]" />
              {totalCount > 0 && (
                <span className="absolute right-0.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand-burgundy px-1 text-[10px] font-semibold text-ink-on-dark">
                  {totalCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Desktop Category Dropdown */}
        {megaOpen && (
          <div className="hidden border-t border-line-subtle bg-surface-pearl px-8 py-6 shadow-card lg:block">
            <div className="mx-auto grid max-w-container gap-8 md:grid-cols-4">
              {parentCategories.map((parent) => {
                const children = categories.filter((c) => c.parentId === parent.id);
                return (
                  <div key={parent.id}>
                    <Link
                      to={`/category/${parent.slug}`}
                      onClick={() => setMegaOpen(false)}
                      className="text-sm font-semibold text-ink-primary hover:underline"
                    >
                      {parent.name}
                    </Link>
                    {children.length > 0 && (
                      <ul className="mt-2 space-y-1.5 text-sm text-ink-secondary">
                        {children.map((child) => (
                          <li key={child.id}>
                            <Link
                              to={`/category/${child.slug}`}
                              onClick={() => setMegaOpen(false)}
                              className="hover:text-ink-primary"
                            >
                              {child.name}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
              {brands.length > 0 && (
                <div className="border-l border-line-subtle pl-6">
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                    Collections &amp; Discovery
                  </p>
                  <ul className="mt-2 space-y-1.5 text-sm text-ink-secondary">
                    {brands.map((b) => (
                      <li key={b.id}>
                        <Link
                          to={`/brand/${b.slug}`}
                          onClick={() => setMegaOpen(false)}
                          className="hover:text-ink-primary"
                        >
                          {b.name}
                        </Link>
                      </li>
                    ))}
                    <li>
                      <Link
                        to="/quiz"
                        onClick={() => setMegaOpen(false)}
                        className="font-medium text-ink-primary hover:underline"
                      >
                        Skincare Discovery Quiz
                      </Link>
                    </li>
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Quick Search Bar */}
        {searchOpen && (
          <div className="border-t border-line-subtle bg-surface-pearl px-4 py-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl">
              <form onSubmit={handleSearchSubmit} className="flex gap-2">
                <label htmlFor="storefront-quick-search" className="sr-only">
                  Search skincare and beauty products
                </label>
                <input
                  id="storefront-quick-search"
                  type="search"
                  placeholder="Search serums, cleansers, moisturizers, lip balms..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  className="h-10 flex-1 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  autoFocus
                />
                <button
                  type="submit"
                  className="min-h-[40px] rounded-btn bg-brand-burgundy px-4 text-sm font-medium text-ink-on-dark hover:bg-brand-burgundy-deep"
                >
                  Search
                </button>
              </form>

              {debouncedSearch.length >= 2 && (
                <div className="mt-3 rounded-btn border border-line-subtle bg-surface-ivory p-3">
                  {liveSearchQuery.isLoading ? (
                    <p className="text-xs text-ink-secondary">Searching catalogue...</p>
                  ) : (liveSearchQuery.data?.items ?? []).length === 0 ? (
                    <p className="text-xs text-ink-secondary">
                      No matching active products found for &ldquo;{debouncedSearch}&rdquo;.
                    </p>
                  ) : (
                    <ul className="divide-y divide-line-subtle text-sm">
                      {(liveSearchQuery.data?.items ?? []).map((p) => {
                        const v = p.variants[0];
                        const img = p.images[0];
                        return (
                          <li key={p.id}>
                            <Link
                              to={`/product/${p.slug}`}
                              onClick={() => setSearchOpen(false)}
                              className="flex items-center justify-between gap-3 py-2 hover:text-ink-primary"
                            >
                              <div className="flex items-center gap-3">
                                {img && (
                                  <img
                                    src={resolveStorageMediaUrl(img.storageBucket, img.storagePath)}
                                    alt={img.altText || p.name}
                                    className="h-10 w-8 rounded object-cover"
                                  />
                                )}
                                <span>{p.name}</span>
                              </div>
                              <span className="text-xs font-semibold">
                                {v ? formatMoney(getEffectiveVariantPrice(v), v.currency) : ''}
                              </span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="max-h-[calc(100vh-4rem)] overflow-y-auto border-t border-line-subtle bg-surface-pearl p-5 lg:hidden">
            <nav aria-label="Mobile storefront navigation" className="space-y-4">
              <div className="space-y-2 border-b border-line-subtle pb-4">
                <Link to="/shop" className="block py-1.5 text-sm font-semibold text-ink-primary">
                  Shop All Products
                </Link>
                {parentCategories.map((c) => (
                  <Link
                    key={c.id}
                    to={`/category/${c.slug}`}
                    className="block py-1.5 text-sm text-ink-secondary"
                  >
                    {c.name}
                  </Link>
                ))}
              </div>
              <div className="space-y-2 text-sm text-ink-secondary">
                <Link to="/routines" className="block py-1.5">
                  Curated Routines
                </Link>
                <Link to="/ingredients" className="block py-1.5">
                  Ingredient Standards
                </Link>
                <Link to="/quiz" className="block py-1.5">
                  Skincare Discovery Quiz
                </Link>
                <Link to="/journal" className="block py-1.5">
                  ANEXIA Journal
                </Link>
                <Link to="/wishlist" className="block py-1.5">
                  Wishlist ({wishlistIds.length})
                </Link>
                <Link to={customer ? '/account' : '/login'} className="block py-1.5">
                  {customer ? `Account (${customer.fullName})` : 'Sign In / Register'}
                </Link>
                <Link to="/contact" className="block py-1.5">
                  Customer Care
                </Link>
              </div>
            </nav>
          </div>
        )}
      </header>

      <main id="main-content" className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-line-subtle bg-surface-pearl text-ink-primary">
        <div className="mx-auto grid max-w-container gap-8 px-4 py-12 sm:grid-cols-2 sm:px-6 md:grid-cols-5 lg:px-8">
          <div className="space-y-3 sm:col-span-2">
            <BrandWordmark />
            <p className="max-w-sm text-xs leading-relaxed text-ink-secondary">
              Simple, transparent skincare and beauty essentials crafted for everyday skin comfort
              across India.
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-primary">Shop</p>
            <ul className="mt-3 space-y-2 text-xs text-ink-secondary">
              <li>
                <Link to="/shop" className="hover:text-ink-primary">
                  All Products
                </Link>
              </li>
              {parentCategories.map((c) => (
                <li key={c.id}>
                  <Link to={`/category/${c.slug}`} className="hover:text-ink-primary">
                    {c.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-primary">Help</p>
            <ul className="mt-3 space-y-2 text-xs text-ink-secondary">
              <li>
                <Link to="/track-order" className="hover:text-ink-primary">
                  Track Order
                </Link>
              </li>
              <li>
                <Link
                  to={customer ? '/account/orders' : '/login'}
                  className="hover:text-ink-primary"
                >
                  Orders &amp; Account
                </Link>
              </li>
              <li>
                <Link to="/contact" className="hover:text-ink-primary">
                  Contact &amp; Support
                </Link>
              </li>
              <li>
                <Link to="/policies" className="hover:text-ink-primary">
                  Policies &amp; Disclaimers
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-primary">About</p>
            <ul className="mt-3 space-y-2 text-xs text-ink-secondary">
              <li>
                <Link to="/routines" className="hover:text-ink-primary">
                  Curated Routines
                </Link>
              </li>
              <li>
                <Link to="/ingredients" className="hover:text-ink-primary">
                  Ingredients
                </Link>
              </li>
              <li>
                <Link to="/quiz" className="hover:text-ink-primary">
                  Discovery Quiz
                </Link>
              </li>
              <li>
                <Link to="/journal" className="hover:text-ink-primary">
                  Journal
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-line-subtle px-4 py-4 text-center text-xs text-ink-secondary">
          &copy; {new Date().getFullYear()} ANEXIA · India
        </div>
      </footer>

      <CartDrawer />
    </div>
  );
}
