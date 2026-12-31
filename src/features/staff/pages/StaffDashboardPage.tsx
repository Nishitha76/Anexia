import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Boxes, CheckSquare, ClipboardList, History, MessageSquare, Truck } from 'lucide-react';
import { getStaffWorkSummary } from '@/services/staffService';
import { useStaffAuth } from '../staffAuthContextValue';
import { StaffBadge, StaffPageHeader, StaffStateBox } from '../components/StaffUi';

export function StaffDashboardPage() {
  const { session, can, canAny } = useStaffAuth();
  const summaryQuery = useQuery({
    queryKey: ['staff', 'work-summary'],
    queryFn: getStaffWorkSummary,
  });

  const ownCards = summaryQuery.data
    ? [
        { label: 'My Open Tasks', value: summaryQuery.data.own.openTasks },
        { label: 'My Completed Tasks', value: summaryQuery.data.own.completedTasks },
        { label: 'My Assigned Orders', value: summaryQuery.data.own.assignedOrders },
        { label: 'My Active Dispatches', value: summaryQuery.data.own.assignedShipments },
        { label: 'My Open Enquiries', value: summaryQuery.data.own.assignedEnquiries },
        { label: 'My Logged Actions (7d)', value: summaryQuery.data.own.actionsLast7Days },
      ]
    : [];

  return (
    <div className="space-y-8">
      <StaffPageHeader
        title={`Welcome, ${session?.displayName ?? 'Team'}`}
        description="Your operational queues, assigned tasks, and personal activity — scoped strictly to your approved permissions."
        actions={
          <div className="flex flex-wrap gap-2">
            {(session?.roles ?? []).map((r) => (
              <StaffBadge key={r.key} tone="brand">
                {r.name}
              </StaffBadge>
            ))}
          </div>
        }
      />

      <StaffStateBox
        isLoading={summaryQuery.isLoading}
        error={summaryQuery.error instanceof Error ? summaryQuery.error : null}
        isEmpty={!summaryQuery.data}
        emptyTitle="Operational summary unavailable"
      >
        {summaryQuery.data && (
          <div className="space-y-8">
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-2xl">My Work Summary</h2>
                <StaffBadge tone="neutral">Personal Scope Only</StaffBadge>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {ownCards.map((card) => (
                  <div
                    key={card.label}
                    className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft"
                  >
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-secondary">
                      {card.label}
                    </p>
                    <p className="mt-2 font-display text-3xl text-ink-primary">{card.value}</p>
                  </div>
                ))}
              </div>
            </section>

            {summaryQuery.data.teamOperational && can('reports.view_operational') && (
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-2xl">Team Operational Queues</h2>
                  <StaffBadge tone="brand">Counts Only · No Revenue/Exports</StaffBadge>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft">
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-secondary">
                      Confirmed Orders to Pack
                    </p>
                    <p className="mt-2 font-display text-3xl text-ink-primary">
                      {summaryQuery.data.teamOperational.confirmedOrders}
                    </p>
                  </div>
                  <div className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft">
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-secondary">
                      Packed Orders to Dispatch
                    </p>
                    <p className="mt-2 font-display text-3xl text-ink-primary">
                      {summaryQuery.data.teamOperational.packedOrders}
                    </p>
                  </div>
                  <div className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft">
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-secondary">
                      Pending Shipments
                    </p>
                    <p className="mt-2 font-display text-3xl text-ink-primary">
                      {summaryQuery.data.teamOperational.pendingShipments}
                    </p>
                  </div>
                  <div className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft">
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-secondary">
                      Open Support Enquiries
                    </p>
                    <p className="mt-2 font-display text-3xl text-ink-primary">
                      {summaryQuery.data.teamOperational.openEnquiries}
                    </p>
                  </div>
                  <div className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft">
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-secondary">
                      Low Stock SKUs
                    </p>
                    <p className="mt-2 font-display text-3xl text-ink-primary">
                      {summaryQuery.data.teamOperational.lowStockSkus}
                    </p>
                  </div>
                  <div className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft">
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-secondary">
                      Open Team Tasks
                    </p>
                    <p className="mt-2 font-display text-3xl text-ink-primary">
                      {summaryQuery.data.teamOperational.openTasks}
                    </p>
                  </div>
                </div>
              </section>
            )}

            <section className="space-y-3">
              <h2 className="font-display text-2xl">Permitted Quick Actions</h2>
              <div className="flex flex-wrap gap-3">
                {canAny(['orders.view_assigned', 'orders.view']) && (
                  <Link
                    to="/staff/orders"
                    className="inline-flex items-center gap-2 rounded-btn border border-line-strong bg-surface-pearl px-4 py-2.5 text-sm font-medium hover:border-brand-burgundy"
                  >
                    <ClipboardList className="h-4 w-4 text-brand-burgundy" />
                    Orders & Packing
                  </Link>
                )}
                {canAny(['shipments.view', 'shipments.dispatch', 'shipping.manage']) && (
                  <Link
                    to="/staff/shipments"
                    className="inline-flex items-center gap-2 rounded-btn border border-line-strong bg-surface-pearl px-4 py-2.5 text-sm font-medium hover:border-brand-burgundy"
                  >
                    <Truck className="h-4 w-4 text-brand-burgundy" />
                    Shipments & Dispatch
                  </Link>
                )}
                {can('inventory.view') && (
                  <Link
                    to="/staff/inventory"
                    className="inline-flex items-center gap-2 rounded-btn border border-line-strong bg-surface-pearl px-4 py-2.5 text-sm font-medium hover:border-brand-burgundy"
                  >
                    <Boxes className="h-4 w-4 text-brand-burgundy" />
                    Stock Operations
                  </Link>
                )}
                {canAny(['support.view_assigned', 'support.manage']) && (
                  <Link
                    to="/staff/support"
                    className="inline-flex items-center gap-2 rounded-btn border border-line-strong bg-surface-pearl px-4 py-2.5 text-sm font-medium hover:border-brand-burgundy"
                  >
                    <MessageSquare className="h-4 w-4 text-brand-burgundy" />
                    Support Desk
                  </Link>
                )}
                {canAny(['tasks.view_own', 'tasks.manage']) && (
                  <Link
                    to="/staff/tasks"
                    className="inline-flex items-center gap-2 rounded-btn border border-line-strong bg-surface-pearl px-4 py-2.5 text-sm font-medium hover:border-brand-burgundy"
                  >
                    <CheckSquare className="h-4 w-4 text-brand-burgundy" />
                    Operational Tasks
                  </Link>
                )}
                {canAny(['audit.view_own', 'audit.view']) && (
                  <Link
                    to="/staff/activity"
                    className="inline-flex items-center gap-2 rounded-btn border border-line-strong bg-surface-pearl px-4 py-2.5 text-sm font-medium hover:border-brand-burgundy"
                  >
                    <History className="h-4 w-4 text-brand-burgundy" />
                    My Activity
                  </Link>
                )}
              </div>
            </section>
          </div>
        )}
      </StaffStateBox>
    </div>
  );
}
