import { Link, NavLink, Outlet } from 'react-router-dom';
import { BrandWordmark } from './BrandWordmark';

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `text-sm font-medium transition-colors duration-fast ${
    isActive
      ? 'text-ink-primary underline underline-offset-8'
      : 'text-ink-secondary hover:text-ink-primary'
  }`;

/**
 * Shared layout shell providing consistent header, skip link, main landmark, and footer.
 */
export function LayoutShell() {
  return (
    <div className="flex min-h-screen flex-col bg-surface-ivory text-ink-primary">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-btn focus:bg-brand-burgundy focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ink-on-dark"
      >
        Skip to main content
      </a>

      <header className="border-b border-line-subtle bg-surface-pearl">
        <div className="mx-auto flex h-16 max-w-container items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" aria-label="ANEXIA Home">
            <BrandWordmark />
          </Link>

          <nav aria-label="Primary navigation" className="flex items-center gap-6">
            <NavLink to="/" end className={navLinkClass}>
              Storefront
            </NavLink>
            <NavLink to="/admin" className={navLinkClass}>
              Admin
            </NavLink>
            <NavLink to="/staff" className={navLinkClass}>
              Staff
            </NavLink>
          </nav>
        </div>
      </header>

      <main id="main-content" className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-line-subtle bg-surface-pearl text-ink-secondary">
        <div className="mx-auto flex max-w-container flex-col gap-3 px-4 py-8 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <BrandWordmark />
          <p className="text-xs">&copy; {new Date().getFullYear()} ANEXIA. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
