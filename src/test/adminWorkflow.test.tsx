import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AdminLayout } from '@/features/admin/AdminLayout';
import { AdminDashboardPage } from '@/features/admin/pages/AdminDashboardPage';
import { AdminStaffPage } from '@/features/admin/pages/AdminStaffPage';
import { isSupabaseConfigured } from '@/lib/env';
import * as adminAuthService from '@/services/adminAuthService';
import * as adminService from '@/services/adminService';

function renderAdmin(initialPath = '/admin') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminDashboardPage />} />
            <Route path="staff" element={<AdminStaffPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ANEXIA Admin Protected Shell & Least-Privilege Navigation', () => {
  it('blocks unauthenticated users at Admin Sign In and reflects environment configuration state', async () => {
    vi.spyOn(adminAuthService, 'getAdminSession').mockResolvedValueOnce(null);
    renderAdmin('/admin');

    expect(await screen.findByRole('heading', { name: /admin sign in/i })).toBeInTheDocument();
    const submitBtn = screen.getByRole('button', { name: /sign in to admin/i });
    if (isSupabaseConfigured) {
      expect(submitBtn).toBeEnabled();
    } else {
      expect(screen.getByText(/supabase setup required/i)).toBeInTheDocument();
      expect(submitBtn).toBeDisabled();
    }
  });

  it('restricts sidebar modules by RBAC permissions for non-owner roles', async () => {
    vi.spyOn(adminAuthService, 'getAdminSession').mockResolvedValueOnce({
      id: 'u-cat',
      email: 'cat@anexia.in',
      displayName: 'Catalogue Editor',
      isActive: true,
      roles: ['catalogue_manager'],
      permissions: ['dashboard.view', 'catalogue.manage'],
    });
    vi.spyOn(adminService, 'listAdminNotifications').mockResolvedValueOnce([]);
    vi.spyOn(adminService, 'getDashboardSnapshot').mockResolvedValueOnce({
      metrics: {
        totalOrders: 0,
        grossOrderValue: 0,
        netSales: 0,
        aov: 0,
        totalProducts: 0,
        activeProducts: 0,
        lowStockCount: 0,
        outOfStockCount: 0,
        pendingFulfilmentCount: 0,
      },
      recentOrders: [],
      recentMovements: [],
    });

    renderAdmin('/admin');

    expect(await screen.findByRole('heading', { name: /overview/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /products & variants/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /staff & access/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /tax & invoices/i })).not.toBeInTheDocument();
  });

  it('denies direct /admin/staff navigation for non-staff-managers and provides full Admin staff controls for owner_admin', async () => {
    vi.spyOn(adminAuthService, 'getAdminSession').mockResolvedValueOnce({
      id: 'u-cat',
      email: 'cat@anexia.in',
      displayName: 'Catalogue Editor',
      isActive: true,
      roles: ['catalogue_manager'],
      permissions: ['dashboard.view', 'catalogue.manage'],
    });
    vi.spyOn(adminService, 'listAdminNotifications').mockResolvedValueOnce([]);

    const deniedRender = renderAdmin('/admin/staff');
    expect(await screen.findByRole('heading', { name: /access denied/i })).toBeInTheDocument();
    deniedRender.unmount();

    vi.spyOn(adminAuthService, 'getAdminSession').mockResolvedValueOnce({
      id: 'u-owner',
      email: 'owner@anexia.in',
      displayName: 'ANEXIA Owner',
      isActive: true,
      roles: ['owner_admin'],
      permissions: ['dashboard.view', 'staff.manage'],
    });
    vi.spyOn(adminService, 'listAdminNotifications').mockResolvedValueOnce([]);
    vi.spyOn(adminService, 'listStaffAndRoles').mockResolvedValueOnce({
      phase3SchemaReady: true,
      permissionsCatalog: [
        { key: 'staff.dashboard.view', module: 'staff', description: 'Staff portal' },
        { key: 'staff.manage', module: 'staff', description: 'Manage staff' },
      ],
      roles: [
        {
          id: 'r-op',
          key: 'order_processor',
          name: 'Order Processor',
          description: 'Pack orders',
          permissions: ['staff.dashboard.view'],
        },
      ],
      admins: [
        {
          userId: 'u-inv-1',
          email: 'invited.staff@anexia.in',
          displayName: 'Riya Sharma',
          isActive: false,
          accountStatus: 'invited',
          department: 'Fulfilment',
          jobTitle: 'Order Processor',
          phone: '',
          employeeCode: 'ALR-02',
          roleIds: ['r-op'],
          roleKeys: ['order_processor'],
          roleNames: ['Order Processor'],
          overrides: [],
          createdAt: '2026-12-05T00:00:00Z',
        },
      ],
    });

    renderAdmin('/admin/staff');

    expect(
      await screen.findByRole('heading', { name: /create or provision staff account/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /resend invite/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /reset password \/ access/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /review activity logs/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /edit profile details/i })).toBeInTheDocument();
  });
});
