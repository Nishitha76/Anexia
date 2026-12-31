import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  Boxes,
  CheckSquare,
  ClipboardList,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import { BrandWordmark } from '@/components/BrandWordmark';
import { Button } from '@/components/Button';
import { listStaffNotifications } from '@/services/staffService';
import { StaffAuthProvider } from './StaffAuthContext';
import { useStaffAuth } from './staffAuthContextValue';
import { StaffLoginPage } from './StaffLoginPage';

interface StaffNavItem {
  to: string;
  label: string;
  permissions?: string[];
  icon: typeof LayoutDashboard;
  end?: boolean;
}

const staffNavItems: StaffNavItem[] = [
  {
    to: '/staff',
    label: 'Overview',
    icon: LayoutDashboard,
    end: true,
    permissions: ['staff.dashboard.view', 'dashboard.view'],
  },
  {
    to: '/staff/orders',
    label: 'Orders & Packing',
    icon: ClipboardList,
    permissions: ['orders.view_assigned', 'orders.view'],
  },
  {
    to: '/staff/shipments',
    label: 'Shipments & Dispatch',
    icon: Truck,
    permissions: ['shipments.view', 'shipments.dispatch', 'shipping.manage'],
  },
  {
    to: '/staff/inventory',
    label: 'Stock Operations',
    icon: Boxes,
    permissions: ['inventory.view'],
  },
  {
    to: '/staff/support',
    label: 'Support Desk',
    icon: MessageSquare,
    permissions: ['support.view_assigned', 'support.manage'],
  },
  {
    to: '/staff/tasks',
    label: 'Operational Tasks',
    icon: CheckSquare,
    permissions: ['tasks.view_own', 'tasks.manage'],
  },
  { to: '/staff/notifications', label: 'Notifications', icon: Bell },
  {
    to: '/staff/activity',
    label: 'My Activity',
    icon: History,
    permissions: ['audit.view_own', 'audit.view'],
  },
  { to: '/staff/profile', label: 'My Profile', icon: UserCheck },
];

const PRIVILEGED_ADMIN_PERMS = [
  'staff.manage',
  'catalogue.manage',
  'tax.manage',
  'settings.manage',
  'promotions.manage',
  'customers.manage',
  'content.manage',
];

function StaffProtectedShell() {
  const { session, isLoading, signOut, canAny } = useStaffAuth();
  const { pathname } = useLocation();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  const notificationsQuery = useQuery({
    queryKey: ['staff', 'notifications'],
    queryFn: listStaffNotifications,
    enabled: Boolean(session?.authorized),
  });

  const unreadCount = (notificationsQuery.data ?? []).filter((n) => !n.isRead).length;

  const visibleNav = useMemo(
    () => staffNavItems.filter((item) => !item.permissions || canAny(item.permissions)),
    [canAny],
  );

  const canOpenAdmin = useMemo(() => canAny(PRIVILEGED_ADMIN_PERMS), [canAny]);

  const activeCrumb =
    staffNavItems.find((item) => (item.end ? pathname === item.to : pathname.startsWith(item.to)))
      ?.label ?? 'Staff';

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface-ivory text-sm text-ink-secondary">
        Verifying ANEXIA staff workspace session...
      </div>
    );
  }

  if (!session || !session.authorized) {
    return <StaffLoginPage />;
  }

  const renderLinks = (compact: boolean) => (
    <nav aria-label="Staff workspace sections" className="space-y-1">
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
    <div className="min-h-screen bg-surface-ivory text-ink-primary">
      <div className="flex min-h-screen">
        <aside
          className={`hidden shrink-0 border-r border-line-subtle bg-surface-pearl transition-all lg:flex lg:flex-col ${
            sidebarCollapsed ? 'w-16' : 'w-64'
          }`}
        >
          <div className="flex items-center justify-between border-b border-line-subtle px-4 py-4">
            {!sidebarCollapsed && (
              <Link to="/staff" className="flex flex-col">
                <BrandWordmark tone="dark" responsive />
                <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-brand-burgundy-soft">
                  Staff Portal
                </span>
              </Link>
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed((v) => !v)}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="rounded-btn p-1.5 text-ink-secondary hover:bg-surface-sand"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-3">{renderLinks(sidebarCollapsed)}</div>
        </aside>

        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div className="w-72 overflow-y-auto border-r border-line-subtle bg-surface-pearl p-4">
              <div className="mb-4 flex items-center justify-between">
                <BrandWordmark tone="dark" responsive />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close staff navigation"
                  className="rounded-btn p-1.5 text-ink-primary hover:bg-surface-sand"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {renderLinks(false)}
            </div>
            <button
              type="button"
              aria-label="Dismiss backdrop"
              className="flex-1 bg-black/40"
              onClick={() => setMobileMenuOpen(false)}
            />
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle bg-surface-pearl/95 px-5 py-3.5 backdrop-blur">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open staff menu"
                className="rounded-btn p-1.5 text-ink-primary hover:bg-surface-sand lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="text-xs text-ink-secondary">
                <span>Staff</span> /{' '}
                <span className="font-semibold text-ink-primary">{activeCrumb}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                to="/staff/notifications"
                className="relative rounded-btn border border-line-subtle bg-surface-ivory px-2.5 py-1.5 text-xs font-medium hover:border-brand-burgundy"
              >
                <Bell className="mr-1.5 inline h-3.5 w-3.5" aria-hidden="true" />
                Alerts
                {unreadCount > 0 && (
                  <span className="ml-1.5 rounded-pill bg-brand-burgundy px-1.5 py-0.5 text-[10px] font-bold text-ink-on-dark">
                    {unreadCount}
                  </span>
                )}
              </Link>

              <Link
                to="/"
                className="rounded-btn border border-line-subtle bg-surface-ivory px-2.5 py-1.5 text-xs font-medium hover:border-brand-burgundy"
              >
                Storefront
              </Link>

              {canOpenAdmin && (
                <Link
                  to="/admin"
                  className="rounded-btn border border-line-subtle bg-surface-ivory px-2.5 py-1.5 text-xs font-medium hover:border-brand-burgundy"
                >
                  Admin Panel
                </Link>
              )}

              <div className="hidden text-right sm:block">
                <p className="text-xs font-semibold text-ink-primary">{session.displayName}</p>
                <p className="text-[11px] text-ink-secondary">
                  {session.roles.map((r) => r.name).join(', ') || 'Staff'}
                  {session.department ? ` · ${session.department}` : ''}
                </p>
              </div>

              <Button
                variant="secondary"
                onClick={() => void signOut()}
                className="min-h-[36px] px-3 text-xs"
              >
                <LogOut className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Sign Out
              </Button>
            </div>
          </header>

          <main className="flex-1 px-5 py-7 md:px-8">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}

export function StaffLayout() {
  return (
    <StaffAuthProvider>
      <StaffProtectedShell />
    </StaffAuthProvider>
  );
}
