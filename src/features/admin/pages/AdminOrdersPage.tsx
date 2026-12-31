import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/Button';
import { formatMoney, getAllowedNextOrderStatuses } from '@/lib/adminRules';
import { listOrders, reconcileOrderPayment, transitionOrderStatus } from '@/services/adminService';
import { downloadPrivateOrderInvoice } from '@/services/paymentService';
import type { OrderRecord, OrderStatus } from '@/types/admin';
import {
  AdminBadge,
  AdminPageHeader,
  AdminStateBox,
  ConfirmActionModal,
  PaginationBar,
} from '../components/AdminUi';

const PAGE_SIZE = 10;

export function AdminOrdersPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [note, setNote] = useState('');
  const [pendingCancelOrder, setPendingCancelOrder] = useState<OrderRecord | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const ordersQuery = useQuery({ queryKey: ['admin', 'orders'], queryFn: listOrders });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (ordersQuery.data ?? []).filter((o) => {
      const matchStatus = statusFilter === 'all' || o.orderStatus === statusFilter;
      const matchQuery =
        !q ||
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerNameSnapshot.toLowerCase().includes(q) ||
        o.customerEmailSnapshot.toLowerCase().includes(q);
      return matchStatus && matchQuery;
    });
  }, [ordersQuery.data, statusFilter, search]);

  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const transitionMutation = useMutation({
    mutationFn: (params: { orderId: string; nextStatus: OrderStatus }) =>
      transitionOrderStatus({ orderId: params.orderId, nextStatus: params.nextStatus, note }),
    onSuccess: () => {
      setErrorMsg(null);
      setPendingCancelOrder(null);
      setSelectedOrder(null);
      setNote('');
      queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Transition failed'),
  });

  return (
    <div>
      <AdminPageHeader
        title="Orders"
        description="Persisted order snapshots and status transitions. Payment status reflects no active gateway integration in Phase 1."
      />

      {errorMsg && (
        <div role="alert" className="mb-4 rounded-btn bg-[#FBEBEC] p-3 text-xs text-status-error">
          {errorMsg}
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-3">
        <input
          type="search"
          aria-label="Search orders"
          placeholder="Search order number, name, or email..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="h-10 min-w-[220px] flex-1 rounded-btn border border-line-strong bg-surface-pearl px-3 text-sm"
        />
        <select
          aria-label="Filter by order status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'all' | OrderStatus);
            setPage(1);
          }}
          className="h-10 rounded-btn border border-line-strong bg-surface-pearl px-3 text-sm"
        >
          <option value="all">All Statuses</option>
          <option value="pending_confirmation">Pending Confirmation</option>
          <option value="confirmed">Confirmed</option>
          <option value="packed">Packed</option>
          <option value="shipped">Shipped</option>
          <option value="delivered">Delivered</option>
          <option value="cancelled">Cancelled</option>
          <option value="refund_requested">Refund Requested</option>
          <option value="refunded">Refunded</option>
        </select>
      </div>

      <AdminStateBox
        isLoading={ordersQuery.isLoading}
        error={ordersQuery.error instanceof Error ? ordersQuery.error : null}
        isEmpty={paged.length === 0}
        emptyTitle="No orders found"
        emptyDescription="Persisted customer orders will appear here."
      >
        <div className="overflow-x-auto rounded-card border border-line-subtle bg-surface-pearl shadow-soft">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line-subtle bg-surface-sand/60 text-xs uppercase text-ink-secondary">
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Payment State</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-subtle">
              {paged.map((o) => (
                <tr key={o.id}>
                  <td className="px-4 py-3 font-semibold">{o.orderNumber}</td>
                  <td className="px-4 py-3">
                    <p>{o.customerNameSnapshot}</p>
                    <p className="text-xs text-ink-secondary">{o.customerEmailSnapshot}</p>
                  </td>
                  <td className="px-4 py-3 font-medium">
                    {formatMoney(o.totalAmount, o.currency)}
                  </td>
                  <td className="px-4 py-3 text-xs">{o.paymentStatus}</td>
                  <td className="px-4 py-3">
                    <AdminBadge tone="burgundy">{o.orderStatus}</AdminBadge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedOrder(o);
                        setNote(o.adminNotes);
                      }}
                      className="text-xs font-semibold text-brand-burgundy hover:underline"
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <PaginationBar
          page={page}
          totalItems={filtered.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </AdminStateBox>

      {selectedOrder && (
        <div className="mt-8 rounded-card border border-line-strong bg-surface-pearl p-6 shadow-soft">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line-subtle pb-4">
            <div>
              <h2 className="font-display text-2xl">{selectedOrder.orderNumber}</h2>
              <p className="text-xs text-ink-secondary">
                {selectedOrder.customerNameSnapshot} · {selectedOrder.customerEmailSnapshot}
              </p>
              <p className="mt-1 text-xs text-ink-secondary">
                Payment: <strong>{selectedOrder.paymentMethod ?? 'razorpay'}</strong> (
                {selectedOrder.paymentStatus})
                {selectedOrder.razorpayOrderId
                  ? ` · RZP Order: ${selectedOrder.razorpayOrderId}`
                  : ''}
                {selectedOrder.razorpayPaymentId
                  ? ` · RZP Payment: ${selectedOrder.razorpayPaymentId}`
                  : ''}
                {selectedOrder.invoiceNumber ? ` · Invoice: ${selectedOrder.invoiceNumber}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedOrder.invoiceNumber && (
                <Button
                  variant="secondary"
                  className="min-h-[34px] px-3 text-xs"
                  onClick={async () => {
                    const { signedUrl } = await downloadPrivateOrderInvoice({
                      orderId: selectedOrder.id,
                    });
                    window.open(signedUrl, '_blank', 'noopener,noreferrer');
                  }}
                >
                  Download Invoice PDF
                </Button>
              )}
              {selectedOrder.paymentMethod === 'razorpay' &&
                selectedOrder.razorpayOrderId &&
                selectedOrder.paymentStatus !== 'captured' && (
                  <Button
                    variant="secondary"
                    className="min-h-[34px] px-3 text-xs"
                    onClick={async () => {
                      await reconcileOrderPayment(selectedOrder.id);
                      window.location.reload();
                    }}
                  >
                    Reconcile Razorpay
                  </Button>
                )}
              <Button variant="text" onClick={() => setSelectedOrder(null)}>
                Close
              </Button>
            </div>
          </div>
          <ul className="mt-4 divide-y divide-line-subtle text-sm">
            {selectedOrder.items.map((it) => (
              <li key={it.id} className="flex justify-between py-2">
                <span>
                  {it.productNameSnapshot} ({it.variantLabelSnapshot}) [{it.skuSnapshot}] &times;{' '}
                  {it.quantity}
                </span>
                <span>{formatMoney(it.lineTotal, selectedOrder.currency)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4">
            <label htmlFor="ord-note" className="block text-xs font-semibold">
              Order Event Note
            </label>
            <input
              id="ord-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {getAllowedNextOrderStatuses(selectedOrder.orderStatus).map((nextStatus) => (
              <Button
                key={nextStatus}
                variant={nextStatus === 'cancelled' ? 'secondary' : 'primary'}
                isLoading={transitionMutation.isPending}
                onClick={() => {
                  if (nextStatus === 'cancelled') {
                    setPendingCancelOrder(selectedOrder);
                  } else {
                    transitionMutation.mutate({ orderId: selectedOrder.id, nextStatus });
                  }
                }}
              >
                Move to {nextStatus}
              </Button>
            ))}
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(pendingCancelOrder)}
        title="Cancel order?"
        message={`Cancel ${pendingCancelOrder?.orderNumber ?? ''}? This transition is logged in order_events and audit_logs.`}
        confirmLabel="Cancel Order"
        isPending={transitionMutation.isPending}
        onCancel={() => setPendingCancelOrder(null)}
        onConfirm={() => {
          if (pendingCancelOrder) {
            transitionMutation.mutate({ orderId: pendingCancelOrder.id, nextStatus: 'cancelled' });
          }
        }}
      />
    </div>
  );
}
