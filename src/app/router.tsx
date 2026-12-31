import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { NotFoundPage } from '@/components/NotFoundPage';
import { RouteErrorElement, isStaleChunkError } from '@/components/RouteErrorElement';
import { RouteFallback } from '@/components/RouteFallback';

const CHUNK_RELOAD_STORAGE_KEY = 'anexia_chunk_reload_at';

async function loadWithRetry<T>(factory: () => Promise<T>): Promise<T> {
  try {
    const loaded = await factory();
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(CHUNK_RELOAD_STORAGE_KEY);
    }
    return loaded;
  } catch (error) {
    if (typeof window !== 'undefined' && isStaleChunkError(error)) {
      const lastReloadRaw = window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY);
      const lastReload = lastReloadRaw ? Number(lastReloadRaw) : 0;
      if (!Number.isFinite(lastReload) || Date.now() - lastReload > 15000) {
        window.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(Date.now()));
        window.location.reload();
        await new Promise<void>(() => {});
      }
    }
    throw error;
  }
}

// Customer Storefront (lazy-loaded)
const StorefrontLayout = lazy(() =>
  loadWithRetry(() =>
    import('@/features/storefront/components/StorefrontLayout').then((m) => ({
      default: m.StorefrontLayout,
    })),
  ),
);
const HomePage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/storefront/pages/HomePage').then((m) => ({ default: m.HomePage })),
  ),
);
const ShopPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/storefront/pages/ShopPage').then((m) => ({ default: m.ShopPage })),
  ),
);
const ProductDetailPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/storefront/pages/ProductDetailPage').then((m) => ({
      default: m.ProductDetailPage,
    })),
  ),
);
const CartPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/storefront/pages/CartPage').then((m) => ({ default: m.CartPage })),
  ),
);
const WishlistPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/storefront/pages/WishlistPage').then((m) => ({ default: m.WishlistPage })),
  ),
);
const LoginPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/storefront/pages/CustomerAuthPages').then((m) => ({
      default: m.LoginPage,
    })),
  ),
);
const RegisterPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/storefront/pages/CustomerAuthPages').then((m) => ({
      default: m.RegisterPage,
    })),
  ),
);
const ForgotPasswordPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/storefront/pages/CustomerAuthPages').then((m) => ({
      default: m.ForgotPasswordPage,
    })),
  ),
);
const AccountPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/storefront/pages/AccountPage').then((m) => ({ default: m.AccountPage })),
  ),
);
const OrderDetailPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/storefront/pages/OrderDetailPage').then((m) => ({
      default: m.OrderDetailPage,
    })),
  ),
);
const CheckoutPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/storefront/pages/CheckoutPage').then((m) => ({ default: m.CheckoutPage })),
  ),
);
const TrackOrderPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/storefront/pages/TrackOrderPage').then((m) => ({
      default: m.TrackOrderPage,
    })),
  ),
);
const RoutinesPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/storefront/pages/RoutinesPage').then((m) => ({ default: m.RoutinesPage })),
  ),
);
const IngredientsPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/storefront/pages/IngredientsPage').then((m) => ({
      default: m.IngredientsPage,
    })),
  ),
);
const QuizPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/storefront/pages/QuizPage').then((m) => ({ default: m.QuizPage })),
  ),
);
const JournalPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/storefront/pages/JournalPage').then((m) => ({ default: m.JournalPage })),
  ),
);
const ContactPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/storefront/pages/ContactPage').then((m) => ({ default: m.ContactPage })),
  ),
);
const PoliciesPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/storefront/pages/PoliciesPage').then((m) => ({ default: m.PoliciesPage })),
  ),
);

// Phase 1 Admin Panel (lazy-loaded & isolated)
const AdminLayout = lazy(() =>
  loadWithRetry(() =>
    import('@/features/admin/AdminLayout').then((m) => ({ default: m.AdminLayout })),
  ),
);
const AdminDashboardPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/admin/pages/AdminDashboardPage').then((m) => ({
      default: m.AdminDashboardPage,
    })),
  ),
);
const AdminProductsPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/admin/pages/AdminProductsPage').then((m) => ({
      default: m.AdminProductsPage,
    })),
  ),
);
const AdminCategoriesPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/admin/pages/AdminCategoriesPage').then((m) => ({
      default: m.AdminCategoriesPage,
    })),
  ),
);
const AdminBrandsPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/admin/pages/AdminBrandsPage').then((m) => ({
      default: m.AdminBrandsPage,
    })),
  ),
);
const AdminInventoryPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/admin/pages/AdminInventoryPage').then((m) => ({
      default: m.AdminInventoryPage,
    })),
  ),
);
const AdminSuppliersPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/admin/pages/AdminSuppliersPage').then((m) => ({
      default: m.AdminSuppliersPage,
    })),
  ),
);
const AdminOrdersPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/admin/pages/AdminOrdersPage').then((m) => ({
      default: m.AdminOrdersPage,
    })),
  ),
);
const AdminCustomersPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/admin/pages/AdminCustomersPage').then((m) => ({
      default: m.AdminCustomersPage,
    })),
  ),
);
const AdminCouponsPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/admin/pages/AdminCouponsPage').then((m) => ({
      default: m.AdminCouponsPage,
    })),
  ),
);
const AdminReturnsPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/admin/pages/AdminReturnsPage').then((m) => ({
      default: m.AdminReturnsPage,
    })),
  ),
);
const AdminReviewsPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/admin/pages/AdminReviewsPage').then((m) => ({
      default: m.AdminReviewsPage,
    })),
  ),
);
const AdminContentPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/admin/pages/AdminContentPage').then((m) => ({
      default: m.AdminContentPage,
    })),
  ),
);
const AdminShippingPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/admin/pages/AdminShippingPage').then((m) => ({
      default: m.AdminShippingPage,
    })),
  ),
);
const AdminTaxPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/admin/pages/AdminTaxPage').then((m) => ({
      default: m.AdminTaxPage,
    })),
  ),
);
const AdminPaymentsPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/admin/pages/AdminPaymentsPage').then((m) => ({
      default: m.AdminPaymentsPage,
    })),
  ),
);
const AdminSupportPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/admin/pages/AdminSupportPage').then((m) => ({
      default: m.AdminSupportPage,
    })),
  ),
);
const AdminStaffPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/admin/pages/AdminStaffPage').then((m) => ({
      default: m.AdminStaffPage,
    })),
  ),
);
const AdminNotificationsPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/admin/pages/AdminNotificationsPage').then((m) => ({
      default: m.AdminNotificationsPage,
    })),
  ),
);
const AdminAuditLogsPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/admin/pages/AdminAuditLogsPage').then((m) => ({
      default: m.AdminAuditLogsPage,
    })),
  ),
);
const AdminStoreSettingsPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/admin/pages/AdminStoreSettingsPage').then((m) => ({
      default: m.AdminStoreSettingsPage,
    })),
  ),
);

// Phase 3 Staff Panel & Operations Workspace (lazy-loaded & isolated)
const StaffLayout = lazy(() =>
  loadWithRetry(() =>
    import('@/features/staff/StaffLayout').then((m) => ({ default: m.StaffLayout })),
  ),
);
const StaffDashboardPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/staff/pages/StaffDashboardPage').then((m) => ({
      default: m.StaffDashboardPage,
    })),
  ),
);
const StaffOrdersPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/staff/pages/StaffOrdersPage').then((m) => ({
      default: m.StaffOrdersPage,
    })),
  ),
);
const StaffShipmentsPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/staff/pages/StaffShipmentsPage').then((m) => ({
      default: m.StaffShipmentsPage,
    })),
  ),
);
const StaffInventoryPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/staff/pages/StaffInventoryPage').then((m) => ({
      default: m.StaffInventoryPage,
    })),
  ),
);
const StaffSupportPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/staff/pages/StaffSupportPage').then((m) => ({
      default: m.StaffSupportPage,
    })),
  ),
);
const StaffTasksPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/staff/pages/StaffTasksPage').then((m) => ({
      default: m.StaffTasksPage,
    })),
  ),
);
const StaffNotificationsPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/staff/pages/StaffNotificationsPage').then((m) => ({
      default: m.StaffNotificationsPage,
    })),
  ),
);
const StaffActivityPage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/staff/pages/StaffActivityPage').then((m) => ({
      default: m.StaffActivityPage,
    })),
  ),
);
const StaffProfilePage = lazy(() =>
  loadWithRetry(() =>
    import('@/features/staff/pages/StaffProfilePage').then((m) => ({
      default: m.StaffProfilePage,
    })),
  ),
);

function withSuspense(node: ReactNode) {
  return <Suspense fallback={<RouteFallback />}>{node}</Suspense>;
}

export const router = createBrowserRouter([
  {
    path: '/',
    element: withSuspense(<StorefrontLayout />),
    errorElement: <RouteErrorElement />,
    children: [
      { index: true, element: withSuspense(<HomePage />) },
      { path: 'shop', element: withSuspense(<ShopPage />) },
      { path: 'category/:slug', element: withSuspense(<ShopPage />) },
      { path: 'brand/:slug', element: withSuspense(<ShopPage />) },
      { path: 'search', element: withSuspense(<ShopPage />) },
      { path: 'product/:slug', element: withSuspense(<ProductDetailPage />) },
      { path: 'cart', element: withSuspense(<CartPage />) },
      { path: 'wishlist', element: withSuspense(<WishlistPage />) },
      { path: 'login', element: withSuspense(<LoginPage />) },
      { path: 'register', element: withSuspense(<RegisterPage />) },
      { path: 'forgot-password', element: withSuspense(<ForgotPasswordPage />) },
      { path: 'account', element: withSuspense(<AccountPage />) },
      { path: 'account/profile', element: withSuspense(<AccountPage />) },
      { path: 'account/addresses', element: withSuspense(<AccountPage />) },
      { path: 'account/orders', element: withSuspense(<AccountPage />) },
      { path: 'account/orders/:orderNumber', element: withSuspense(<OrderDetailPage />) },
      { path: 'checkout', element: withSuspense(<CheckoutPage />) },
      {
        path: 'order-confirmation/:orderNumber',
        element: withSuspense(<OrderDetailPage isConfirmation />),
      },
      { path: 'track-order', element: withSuspense(<TrackOrderPage />) },
      { path: 'routines', element: withSuspense(<RoutinesPage />) },
      { path: 'ingredients', element: withSuspense(<IngredientsPage />) },
      { path: 'quiz', element: withSuspense(<QuizPage />) },
      { path: 'journal', element: withSuspense(<JournalPage />) },
      { path: 'contact', element: withSuspense(<ContactPage />) },
      { path: 'policies', element: withSuspense(<PoliciesPage />) },
    ],
  },
  {
    path: '/admin',
    element: withSuspense(<AdminLayout />),
    errorElement: <RouteErrorElement />,
    children: [
      { index: true, element: withSuspense(<AdminDashboardPage />) },
      { path: 'products', element: withSuspense(<AdminProductsPage />) },
      { path: 'categories', element: withSuspense(<AdminCategoriesPage />) },
      { path: 'brands', element: withSuspense(<AdminBrandsPage />) },
      { path: 'inventory', element: withSuspense(<AdminInventoryPage />) },
      { path: 'suppliers', element: withSuspense(<AdminSuppliersPage />) },
      { path: 'orders', element: withSuspense(<AdminOrdersPage />) },
      { path: 'customers', element: withSuspense(<AdminCustomersPage />) },
      { path: 'coupons', element: withSuspense(<AdminCouponsPage />) },
      { path: 'returns', element: withSuspense(<AdminReturnsPage />) },
      { path: 'reviews', element: withSuspense(<AdminReviewsPage />) },
      { path: 'content', element: withSuspense(<AdminContentPage />) },
      { path: 'shipping', element: withSuspense(<AdminShippingPage />) },
      { path: 'tax', element: withSuspense(<AdminTaxPage />) },
      { path: 'payments', element: withSuspense(<AdminPaymentsPage />) },
      { path: 'support', element: withSuspense(<AdminSupportPage />) },
      { path: 'staff', element: withSuspense(<AdminStaffPage />) },
      { path: 'notifications', element: withSuspense(<AdminNotificationsPage />) },
      { path: 'audit-logs', element: withSuspense(<AdminAuditLogsPage />) },
      { path: 'settings', element: withSuspense(<AdminStoreSettingsPage />) },
    ],
  },
  {
    path: '/staff',
    element: withSuspense(<StaffLayout />),
    errorElement: <RouteErrorElement />,
    children: [
      { index: true, element: withSuspense(<StaffDashboardPage />) },
      { path: 'orders', element: withSuspense(<StaffOrdersPage />) },
      { path: 'shipments', element: withSuspense(<StaffShipmentsPage />) },
      { path: 'inventory', element: withSuspense(<StaffInventoryPage />) },
      { path: 'support', element: withSuspense(<StaffSupportPage />) },
      { path: 'tasks', element: withSuspense(<StaffTasksPage />) },
      { path: 'notifications', element: withSuspense(<StaffNotificationsPage />) },
      { path: 'activity', element: withSuspense(<StaffActivityPage />) },
      { path: 'profile', element: withSuspense(<StaffProfilePage />) },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
], {
  basename: import.meta.env.BASE_URL,
});
