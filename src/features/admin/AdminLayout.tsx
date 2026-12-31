import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  Bell,
  Boxes,
  ClipboardList,
  CreditCard,
  FileText,
  FolderTree,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  RotateCcw,
  Settings,
  Shield,
  Star,
  Tag,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { BrandWordmark } from '@/components/BrandWordmark';
import { Button } from '@/components/Button';
import { listAdminNotifications } from '@/services/adminService';
import { AdminAuthProvider } from './AdminAuthContext';
import { useAdminAuth } from './adminAuthContextValue';
import { AdminLoginPage } from './AdminLoginPage';

interface NavItem {
  to: string;
  label: string;
  permission?: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
}

const adminNavItems: NavItem[] = [
  {
    to: '/admin',
    label: 'Overview',
    icon: LayoutDashboard,
    end: true,
    permission: 'dashboard.view',
  },
  {
    to: '/admin/products',
    label: 'Products & Variants',
    icon: Package,
    permission: 'catalogue.manage',
  },
  {
    to: '/admin/categories',
    label: 'Categories',
    icon: FolderTree,
    permission: 'catalogue.manage',
  },
  { to: '/admin/brands', label: 'Brands', icon: Award, permission: 'catalogue.manage' },
  { to: '/admin/inventory', label: 'Stock & Movements', icon: Boxes, permission: 'inventory.view' },
  {
    to: '/admin/suppliers',
    label: 'Suppliers / Dealers',
    icon: Users,
    permission: 'inventory.view',
  },
  { to: '/admin/orders', label: 'Orders', icon: ClipboardList, permission: 'orders.view' },
  { to: '/admin/customers', label: 'Customers', icon: Users, permission: 'customers.view' },
  { to: '/admin/coupons', label: 'Coupons & Promos', icon: Tag, permission: 'promotions.manage' },
  {
    to: '/admin/returns',
    label: 'Returns & Refunds',
    icon: RotateCcw,
    permission: 'returns.manage',
  },
  { to: '/admin/reviews', label: 'Reviews', icon: Star, permission: 'reviews.moderate' },
  { to: '/admin/content', label: 'Banners & Blog', icon: FileText, permission: 'content.manage' },
  { to: '/admin/shipping', label: 'Shipping Settings', icon: Truck, permission: 'shipping.manage' },
  { to: '/admin/tax', label: 'Tax & Invoices', icon: Receipt, permission: 'tax.manage' },
  {
    to: '/admin/payments',
    label: 'Payments & Gateways',
    icon: CreditCard,
    permission: 'settings.manage',
  },
  { to: '/admin/support', label: 'Support', icon: MessageSquare, permission: 'support.manage' },
  { to: '/admin/staff', label: 'Staff & Access', icon: Shield, permission: 'staff.manage' },
  { to: '/admin/notifications', label: 'Notifications', icon: Bell },
  { to: '/admin/audit-logs', label: 'Activity Log', icon: History, permission: 'audit.view' },
  { to: '/admin/settings', label: 'Store Settings', icon: Settings, permission: 'settings.manage' },
];

function AdminProtectedShell() {
  const { user, isLoading, signOut, can } = useAdminAuth();
  const { pathname } = useLocation();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  const notificationsQuery = useQuery({
    queryKey: ['admin', 'notifications'],
    queryFn: listAdminNotifications,
    enabled: Boolean(user),
  });

  const unreadCount = (notificationsQuery.data ?? []).filter((n) => !n.isRead).length;

  const visibleNav = useMemo(
    () => adminNavItems.filter((item) => !item.permission || can(item.permission)),
    [can],
  );

  const activeNavItem = adminNavItems.find((item) =>
    item.end ? pathname === item.to : pathname.startsWith(item.to),
  );
  const activeCrumb = activeNavItem?.label ?? 'Admin';
  const isRouteDenied = Boolean(activeNavItem?.permission && !can(activeNavItem.permission));

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface-ivory text-sm text-ink-secondary">
        Verifying ANEXIA admin session...
      </div>
    );
  }

  if (!user) {
    return <AdminLoginPage />;
  }

  const renderLinks = (compact: boolean) => (
    <nav aria-label="Admin sections" className="space-y-1">
      {visibleNav.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          title={compact ? label : undefined}
          onClick={() => setMobileMenuOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-2.5 rounded-btn border px-3 py-2 text-sm font-medium transition-all ${
              isActive
                ? 'border-brand-burgundy bg-brand-burgundy text-ink-on-dark shadow-soft'
                : 'border-transparent text-ink-primary hover:border-line-subtle hover:bg-surface-sand/70'
            }`
          }
        >
          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
          {!compact && <span className="truncate">{label}</span>}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-screen flex-col bg-surface-ivory text-ink-primary">
      <a
        href="#admin-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-btn focus:bg-brand-burgundy focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ink-on-dark"
      >
        Skip to admin content
      </a>

      <header className="sticky top-0 z-30 border-b border-line-subtle bg-surface-pearl/95 shadow-[0_1px_0_rgba(185,154,104,0.12)] backdrop-blur">
        <div className="flex h-16 items-center justify-between px-4 md:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Toggle mobile admin menu"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="flex h-10 w-10 items-center justify-center rounded-btn hover:bg-surface-sand lg:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <button
              type="button"
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setSidebarCollapsed((v) => !v)}
              className="hidden h-10 w-10 items-center justify-center rounded-btn hover:bg-surface-sand lg:flex"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
            <Link to="/admin" aria-label="ANEXIA Admin Home">
              <BrandWordmark responsive />
            </Link>
            <span className="hidden text-xs text-ink-secondary sm:inline">
              / Admin / <strong className="text-ink-primary">{activeCrumb}</strong>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/admin/notifications"
              aria-label={`Notifications (${unreadCount} unread)`}
              className="relative flex h-10 w-10 items-center justify-center rounded-btn hover:bg-surface-sand"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand-burgundy px-1 text-[10px] font-bold text-ink-on-dark">
                  {unreadCount}
                </span>
              )}
            </Link>
            <div className="hidden text-right sm:block">
              <p className="text-xs font-semibold text-ink-primary">{user.displayName}</p>
              <p className="text-[11px] text-ink-secondary">{user.roles.join(', ') || 'admin'}</p>
            </div>
            <Button variant="secondary" className="min-h-[38px] px-3 text-xs" onClick={signOut}>
              <LogOut className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <div className="flex flex-1">
        <aside
          className={`hidden shrink-0 border-r border-line-subtle bg-surface-pearl p-3 transition-all lg:block ${
            sidebarCollapsed ? 'w-16' : 'w-60'
          }`}
        >
          {renderLinks(sidebarCollapsed)}
        </aside>

        {mobileMenuOpen && (
          <div className="fixed inset-x-0 top-16 z-40 max-h-[calc(100vh-4rem)] overflow-y-auto border-b border-line-subtle bg-surface-pearl p-4 shadow-overlay lg:hidden">
            {renderLinks(false)}
          </div>
        )}

        <main id="admin-main" className="min-w-0 flex-1 p-5 md:p-8">
          <div className="mx-auto max-w-6xl">
            {isRouteDenied ? (
              <div
                role="alert"
                className="rounded-card border border-status-error/30 bg-[#FBEBEC] p-8 text-center"
              >
                <h2 className="font-display text-2xl text-ink-primary">Access Denied</h2>
                <p className="mt-2 text-sm text-ink-secondary">
                  Your account does not hold the <code>{activeNavItem?.permission}</code> permission
                  for this Admin section.
                </p>
              </div>
            ) : (
              <Outlet />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

export function AdminLayout() {
  return (
    <AdminAuthProvider>
      <AdminProtectedShell />
    </AdminAuthProvider>
  );
}
