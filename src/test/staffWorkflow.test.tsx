import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { StaffLayout } from '@/features/staff/StaffLayout';
import { StaffDashboardPage } from '@/features/staff/pages/StaffDashboardPage';
import { StaffOrdersPage } from '@/features/staff/pages/StaffOrdersPage';
import * as staffAuthService from '@/services/staffAuthService';
import * as staffService from '@/services/staffService';
import type { StaffSessionContext } from '@/types/staff';

function renderStaff(initialPath = '/staff') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/staff" element={<StaffLayout />}>
            <Route index element={<StaffDashboardPage />} />
            <Route path="orders" element={<StaffOrdersPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ANEXIA Phase 3 Staff Workspace RBAC & Access Controls', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks unauthenticated and customer-only users at Staff Sign In', async () => {
    vi.spyOn(staffAuthService, 'getStaffSession').mockResolvedValueOnce(null);
    renderStaff('/staff');

    expect(await screen.findByText(/staff & operations workspace/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in to staff workspace/i })).toBeInTheDocument();
    expect(
      screen.queryByText(/sign up|register|create account|self-register/i),
    ).not.toBeInTheDocument();
  });

  it('blocks suspended staff accounts from accessing operational routes', async () => {
    const suspendedSession: StaffSessionContext = {
      authorized: false,
      reason: 'status_blocked',
      userId: 'u-susp',
      email: 'susp@anexia.in',
      displayName: 'Suspended User',
      isActive: false,
      accountStatus: 'suspended',
      department: 'Fulfilment',
      jobTitle: 'Order Processor',
      phone: '',
      employeeCode: '',
      roles: [],
      permissions: [],
      overrides: [],
    };
    vi.spyOn(staffAuthService, 'getStaffSession').mockResolvedValueOnce(suspendedSession);
    renderStaff('/staff');

    expect(
      await screen.findByText(/access blocked: your staff account status is "suspended"/i),
    ).toBeInTheDocument();
  });

  it('hides unauthorized sidebar sections and denies direct route navigation for inventory_staff', async () => {
    const invSession: StaffSessionContext = {
      authorized: true,
      userId: 'u-inv',
      email: 'inv@anexia.in',
      displayName: 'Meera Stock',
      isActive: true,
      accountStatus: 'active',
      department: 'Warehouse',
      jobTitle: 'Inventory Staff',
      phone: '',
      employeeCode: 'ALR-INV-02',
      roles: [{ key: 'inventory_staff', name: 'Inventory Staff' }],
      permissions: [
        'staff.dashboard.view',
        'inventory.view',
        'inventory.adjust',
        'tasks.view_own',
        'audit.view_own',
      ],
      overrides: [],
    };
    vi.spyOn(staffAuthService, 'getStaffSession').mockResolvedValueOnce(invSession);
    vi.spyOn(staffService, 'listStaffNotifications').mockResolvedValueOnce([]);

    renderStaff('/staff/orders');

    expect(await screen.findByRole('heading', { name: /access denied/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /stock operations/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /orders & packing/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /shipments & dispatch/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /support desk/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /admin panel/i })).not.toBeInTheDocument();
  });

  it('enforces masked PII vs assigned packing address and omits cancel/refund buttons for order_processor', async () => {
    const processorSession: StaffSessionContext = {
      authorized: true,
      userId: 'u-proc',
      email: 'pack@anexia.in',
      displayName: 'Riya Packer',
      isActive: true,
      accountStatus: 'active',
      department: 'Fulfilment',
      jobTitle: 'Order Processor',
      phone: '',
      employeeCode: 'ALR-OP-03',
      roles: [{ key: 'order_processor', name: 'Order Processor' }],
      permissions: [
        'staff.dashboard.view',
        'orders.view_assigned',
        'orders.update_fulfilment',
        'shipments.view',
        'inventory.view',
        'tasks.view_own',
        'audit.view_own',
      ],
      overrides: [],
    };

    vi.spyOn(staffAuthService, 'getStaffSession').mockResolvedValueOnce(processorSession);
    vi.spyOn(staffService, 'listStaffNotifications').mockResolvedValueOnce([]);
    vi.spyOn(staffService, 'listStaffOperationalOrders').mockResolvedValueOnce([
      {
        id: 'ord-1',
        orderNumber: 'ALR-261204-001',
        orderStatus: 'confirmed',
        paymentStatus: 'not_integrated',
        fulfilmentStatus: 'unfulfilled',
        assignedStaffId: 'u-proc',
        assignedStaffName: 'Riya Packer',
        customerNameDisplay: 'Ananya Verma',
        customerEmailMasked: 'an****@example.com',
        customerPhoneDisplay: '+919876543210',
        shippingCity: 'Mumbai',
        shippingState: 'Maharashtra',
        shippingPostalCode: '400001',
        piiRevealed: true,
        shippingAddressRevealed: {
          recipientName: 'Ananya Verma',
          phone: '+919876543210',
          line1: '14 Marine Drive',
          line2: '',
          city: 'Mumbai',
          state: 'Maharashtra',
          postalCode: '400001',
        },
        internalNotes: '',
        totalAmount: null,
        itemCount: 1,
        items: [
          {
            id: 'oi-1',
            productName: 'Barrier Repair Serum',
            variantLabel: '30 ml',
            sku: 'ALR-SER-01',
            quantity: 1,
          },
        ],
        shipmentId: null,
        shipmentStatus: null,
        carrierName: '',
        trackingNumber: '',
        createdAt: '2026-12-04T10:00:00Z',
        updatedAt: '2026-12-04T10:00:00Z',
      },
    ]);

    renderStaff('/staff/orders');

    expect(await screen.findByText('ALR-261204-001')).toBeInTheDocument();
    expect(screen.getByText(/an\*\*\*\*@example\.com/i)).toBeInTheDocument();
    expect(screen.getByText(/14 Marine Drive/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /mark as packed/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /cancelled/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /refund/i })).not.toBeInTheDocument();
  });

  it('displays team operational queue counts for operations_manager without revenue or export controls', async () => {
    const opsSession: StaffSessionContext = {
      authorized: true,
      userId: 'u-ops',
      email: 'ops@anexia.in',
      displayName: 'Kabir Ops',
      isActive: true,
      accountStatus: 'active',
      department: 'Operations',
      jobTitle: 'Operations Manager',
      phone: '',
      employeeCode: 'ALR-MGR-01',
      roles: [{ key: 'operations_manager', name: 'Operations Manager' }],
      permissions: [
        'staff.dashboard.view',
        'orders.view_assigned',
        'orders.update_fulfilment',
        'orders.assign',
        'shipments.view',
        'shipments.dispatch',
        'inventory.view',
        'inventory.adjust',
        'support.view_assigned',
        'support.assign',
        'tasks.view_own',
        'tasks.manage',
        'audit.view_own',
        'reports.view_operational',
      ],
      overrides: [],
    };

    vi.spyOn(staffAuthService, 'getStaffSession').mockResolvedValueOnce(opsSession);
    vi.spyOn(staffService, 'listStaffNotifications').mockResolvedValueOnce([]);
    vi.spyOn(staffService, 'getStaffWorkSummary').mockResolvedValueOnce({
      scope: 'team_operational',
      own: {
        openTasks: 2,
        completedTasks: 5,
        assignedOrders: 1,
        assignedShipments: 0,
        assignedEnquiries: 1,
        actionsLast7Days: 9,
      },
      teamOperational: {
        confirmedOrders: 3,
        packedOrders: 2,
        pendingShipments: 2,
        openEnquiries: 4,
        lowStockSkus: 1,
        openTasks: 6,
      },
    });

    renderStaff('/staff');

    expect(await screen.findByText(/team operational queues/i)).toBeInTheDocument();
    expect(screen.getByText(/counts only/i)).toBeInTheDocument();
    expect(screen.queryByText(/gross order value/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /export/i })).not.toBeInTheDocument();
  });
});
