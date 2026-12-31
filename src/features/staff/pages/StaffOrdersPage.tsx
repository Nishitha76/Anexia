import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/Button';
import { getAllowedStaffOrderTransitions } from '@/lib/staffRules';
import {
  assignStaffOrder,
  listStaffAssignees,
  listStaffOperationalOrders,
  transitionStaffOrder,
} from '@/services/staffService';
import type { OrderStatus } from '@/types/admin';
import { useStaffAuth } from '../staffAuthContextValue';
import {
  StaffAccessDenied,
  StaffBadge,
  StaffPageHeader,
  StaffStateBox,
} from '../components/StaffUi';

export function StaffOrdersPage() {
  const { session, can, canAny } = useStaffAuth();
  const queryClient = useQueryClient();
  const [notesByOrder, setNotesByOrder] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState<'all' | 'confirmed' | 'packed' | 'shipped'>(
    'all',
  );
  const [actionError, setActionError] = useState<string | null>(null);

  const allowed = canAny(['orders.view_assigned', 'orders.view']);
  const canAssign = can('orders.assign') || can('orders.manage');

  const ordersQuery = useQuery({
    queryKey: ['staff', 'orders'],
    queryFn: listStaffOperationalOrders,
    enabled: allowed,
  });

  const assigneesQuery = useQuery({
    queryKey: ['staff', 'assignees'],
    queryFn: listStaffAssignees,
    enabled: allowed && canAssign,
  });

  const transitionMutation = useMutation({
    mutationFn: (params: { orderId: string; nextStatus: OrderStatus; note: string }) =>
      transitionStaffOrder(params.orderId, params.nextStatus, params.note),
    onSuccess: () => {
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ['staff', 'orders'] });
      void queryClient.invalidateQueries({ queryKey: ['staff', 'work-summary'] });
    },
    onError: (err) => setActionError(err instanceof Error ? err.message : 'Transition failed'),
  });

  const assignMutation = useMutation({
    mutationFn: (params: { orderId: string; staffUserId: string | null }) =>
      assignStaffOrder(params.orderId, params.staffUserId),
    onSuccess: () => {
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ['staff', 'orders'] });
      void queryClient.invalidateQueries({ queryKey: ['staff', 'work-summary'] });
    },
    onError: (err) => setActionError(err instanceof Error ? err.message : 'Assignment failed'),
  });

  if (!allowed) {
    return <StaffAccessDenied permissionLabel="orders.view_assigned" />;
  }

  const filtered = (ordersQuery.data ?? []).filter((o) =>
    statusFilter === 'all' ? true : o.orderStatus === statusFilter,
  );

  return (
    <div className="space-y-6">
      <StaffPageHeader
        title="Orders & Packing Queue"
        description="Operational fulfilment view. Customer email and phone stay masked unless assigned to you for packing or dispatch; cancellations and refunds remain Admin-only."
        actions={
          <select
            aria-label="Filter operational orders"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="h-10 rounded-btn border border-line-strong bg-surface-pearl px-3 text-xs font-semibold"
          >
            <option value="all">All Visible Orders</option>
            <option value="confirmed">Confirmed (To Pack)</option>
            <option value="packed">Packed (To Dispatch)</option>
            <option value="shipped">Shipped</option>
          </select>
        }
      />

      {actionError && (
        <div role="alert" className="rounded-btn bg-[#FBEBEC] p-3 text-xs text-status-error">
          {actionError}
        </div>
      )}

      <StaffStateBox
        isLoading={ordersQuery.isLoading}
        error={ordersQuery.error instanceof Error ? ordersQuery.error : null}
        isEmpty={filtered.length === 0}
        emptyTitle="No operational orders in this view"
        emptyDescription="Assigned orders and open packing/dispatch items will appear here once placed and confirmed."
      >
        <div className="space-y-4">
          {filtered.map((order) => {
            const isAssignedToSelfOrUnassigned =
              order.assignedStaffId === session?.userId || order.assignedStaffId === null;
            const nextStatuses = getAllowedStaffOrderTransitions({
              currentStatus: order.orderStatus,
              permissions: session?.permissions ?? [],
              roles: session?.roles.map((r) => r.key),
              isAssignedToSelfOrUnassigned,
            });

            return (
              <div
                key={order.id}
                className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-mono text-sm font-bold text-ink-primary">
                        {order.orderNumber}
                      </p>
                      <StaffBadge tone="brand">{order.orderStatus}</StaffBadge>
                      <StaffBadge tone="neutral">{order.fulfilmentStatus}</StaffBadge>
                      {order.assignedStaffName && (
                        <StaffBadge tone="success">Assigned: {order.assignedStaffName}</StaffBadge>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-ink-secondary">
                      Customer: {order.customerNameDisplay} · {order.customerEmailMasked}
                      {order.customerPhoneDisplay ? ` · ${order.customerPhoneDisplay}` : ''}
                    </p>
                    <p className="mt-1 text-xs text-ink-secondary">
                      Destination: {order.shippingCity}, {order.shippingState}{' '}
                      {order.shippingPostalCode} · {order.itemCount} item(s)
                    </p>
                  </div>

                  {canAssign && (
                    <div className="flex items-center gap-2">
                      <label className="text-xs font-semibold text-ink-secondary">Assignee:</label>
                      <select
                        aria-label={`Assign order ${order.orderNumber}`}
                        value={order.assignedStaffId ?? ''}
                        disabled={assignMutation.isPending}
                        onChange={(e) =>
                          assignMutation.mutate({
                            orderId: order.id,
                            staffUserId: e.target.value || null,
                          })
                        }
                        className="h-9 rounded-btn border border-line-strong bg-surface-ivory px-2.5 text-xs"
                      >
                        <option value="">Unassigned</option>
                        {(assigneesQuery.data ?? []).map((a) => (
                          <option key={a.userId} value={a.userId}>
                            {a.displayName} {a.department ? `(${a.department})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {order.shippingAddressRevealed && (
                  <div className="mt-3 rounded-btn border border-line-subtle bg-surface-ivory p-3 text-xs">
                    <p className="font-semibold text-ink-primary">
                      Delivery Label (Assigned Packing/Dispatch Access)
                    </p>
                    <p className="mt-1 text-ink-secondary">
                      {order.shippingAddressRevealed.recipientName} ·{' '}
                      {order.shippingAddressRevealed.phone}
                    </p>
                    <p className="text-ink-secondary">
                      {order.shippingAddressRevealed.line1}
                      {order.shippingAddressRevealed.line2
                        ? `, ${order.shippingAddressRevealed.line2}`
                        : ''}
                      , {order.shippingAddressRevealed.city}, {order.shippingAddressRevealed.state}{' '}
                      - {order.shippingAddressRevealed.postalCode}
                    </p>
                  </div>
                )}

                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-line-subtle text-ink-secondary">
                        <th className="py-1.5 pr-4">SKU</th>
                        <th className="py-1.5 pr-4">Product</th>
                        <th className="py-1.5 pr-4">Variant</th>
                        <th className="py-1.5">Qty</th>
                      </tr>
                    </thead>
                    <tbody>
                      {order.items.map((item) => (
                        <tr key={item.id} className="border-b border-line-subtle/50">
                          <td className="py-1.5 pr-4 font-mono">{item.sku}</td>
                          <td className="py-1.5 pr-4 font-medium">{item.productName}</td>
                          <td className="py-1.5 pr-4 text-ink-secondary">{item.variantLabel}</td>
                          <td className="py-1.5 font-semibold">{item.quantity}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {nextStatuses.length > 0 && (
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line-subtle pt-3">
                    {canAssign && (
                      <input
                        type="text"
                        aria-label={`Operational note for ${order.orderNumber}`}
                        placeholder="Optional packing / dispatch note..."
                        value={notesByOrder[order.id] ?? ''}
                        onChange={(e) =>
                          setNotesByOrder((prev) => ({ ...prev, [order.id]: e.target.value }))
                        }
                        className="h-9 min-w-[200px] flex-1 rounded-btn border border-line-strong bg-surface-ivory px-3 text-xs"
                      />
                    )}
                    {nextStatuses.map((next) => (
                      <Button
                        key={next}
                        variant="secondary"
                        className="min-h-[36px] px-3 text-xs"
                        disabled={transitionMutation.isPending}
                        onClick={() =>
                          transitionMutation.mutate({
                            orderId: order.id,
                            nextStatus: next,
                            note: notesByOrder[order.id] ?? '',
                          })
                        }
                      >
                        Mark as {next}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </StaffStateBox>
    </div>
  );
}
