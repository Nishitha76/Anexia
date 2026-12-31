import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Button } from '@/components/Button';
import { formatMoney } from '@/lib/adminRules';
import { getCustomerOrderDetail } from '@/services/customerAccountService';
import {
  createRazorpayOrderSession,
  downloadPrivateOrderInvoice,
  openRazorpayStandardCheckout,
  verifyRazorpayPayment,
} from '@/services/paymentService';
import { useCustomer } from '../context/customerContextValue';

export function OrderDetailPage({ isConfirmation = false }: { isConfirmation?: boolean }) {
  const { orderNumber = '' } = useParams<{ orderNumber: string }>();
  const queryClient = useQueryClient();
  const { customer, isLoading: authLoading } = useCustomer();
  const [paymentActionError, setPaymentActionError] = useState<string | null>(null);
  const [invoiceBusy, setInvoiceBusy] = useState(false);

  const orderQuery = useQuery({
    queryKey: ['storefront', 'order-detail', customer?.customerId, orderNumber],
    queryFn: () => getCustomerOrderDetail(orderNumber),
    enabled: Boolean(customer && orderNumber),
  });

  const retryPaymentMutation = useMutation({
    mutationFn: async (orderId: string) => {
      const session = await createRazorpayOrderSession({ orderId });
      const rzpSuccess = await openRazorpayStandardCheckout(session);
      await verifyRazorpayPayment({
        orderId: session.orderId,
        razorpayOrderId: rzpSuccess.razorpay_order_id,
        razorpayPaymentId: rzpSuccess.razorpay_payment_id,
        razorpaySignature: rzpSuccess.razorpay_signature,
      });
    },
    onSuccess: () => {
      setPaymentActionError(null);
      queryClient.invalidateQueries({ queryKey: ['storefront', 'order-detail'] });
      queryClient.invalidateQueries({ queryKey: ['storefront', 'orders'] });
    },
    onError: (err) =>
      setPaymentActionError(err instanceof Error ? err.message : 'Unable to complete payment'),
  });

  if (authLoading) {
    return (
      <section className="mx-auto max-w-container px-4 py-16 text-sm text-ink-secondary sm:px-6">
        Verifying session...
      </section>
    );
  }

  if (!customer) {
    const target = isConfirmation
      ? `/order-confirmation/${orderNumber}`
      : `/account/orders/${orderNumber}`;
    return <Navigate to={`/login?redirect=${encodeURIComponent(target)}`} replace />;
  }

  const order = orderQuery.data;

  return (
    <section className="mx-auto max-w-4xl space-y-8 px-4 py-12 sm:px-6">
      {orderQuery.isLoading ? (
        <p className="text-sm text-ink-secondary">Loading order record...</p>
      ) : orderQuery.error ? (
        <div role="alert" className="rounded-btn bg-[#FBEBEC] p-4 text-sm text-status-error">
          {orderQuery.error instanceof Error ? orderQuery.error.message : 'Unable to load order'}
        </div>
      ) : !order ? (
        <div className="rounded-card border border-line-subtle bg-surface-pearl p-8 text-center shadow-soft">
          <h1 className="font-display text-3xl text-ink-primary">Order Not Found</h1>
          <p className="mt-2 text-sm text-ink-secondary">
            This order number does not belong to your signed-in customer account or does not exist.
          </p>
          <div className="mt-6">
            <Link to="/account/orders">
              <Button variant="primary">View My Orders</Button>
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="rounded-card border border-brand-champagne/45 bg-surface-pearl p-6 shadow-card">
            {isConfirmation && (
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-burgundy">
                {order.paymentStatus === 'captured'
                  ? 'Order Confirmed & Payment Captured'
                  : order.paymentMethod === 'cod'
                    ? 'Cash on Delivery Order Confirmed'
                    : 'Order Recorded'}
              </p>
            )}
            <div className="mt-1 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="font-display text-4xl font-medium text-brand-burgundy-deep">
                  {order.orderNumber}
                </h1>
                <p className="text-xs text-ink-secondary">
                  Placed on {new Date(order.createdAt).toLocaleString('en-IN')}
                  {order.invoiceNumber ? ` · Invoice ${order.invoiceNumber}` : ''}
                </p>
                {order.razorpayPaymentId && (
                  <p className="mt-1 text-[11px] text-ink-secondary">
                    Payment Ref: <code>{order.razorpayPaymentId}</code>
                  </p>
                )}
              </div>
              <div className="text-right text-xs">
                <p>
                  Order: <strong>{order.orderStatus}</strong>
                </p>
                <p>
                  Payment: <strong>{order.paymentStatus}</strong> (
                  {order.paymentMethod ?? 'razorpay'})
                </p>
                <p>
                  Fulfilment: <strong>{order.fulfilmentStatus}</strong>
                </p>
                <div className="mt-2 flex flex-wrap justify-end gap-2">
                  {order.invoiceAvailable && (
                    <Button
                      variant="secondary"
                      className="min-h-[34px] px-3 text-xs"
                      isLoading={invoiceBusy}
                      onClick={async () => {
                        setInvoiceBusy(true);
                        setPaymentActionError(null);
                        try {
                          const { signedUrl } = await downloadPrivateOrderInvoice({
                            orderNumber: order.orderNumber,
                          });
                          window.open(signedUrl, '_blank', 'noopener,noreferrer');
                        } catch (err) {
                          setPaymentActionError(
                            err instanceof Error ? err.message : 'Unable to download invoice',
                          );
                        } finally {
                          setInvoiceBusy(false);
                        }
                      }}
                    >
                      Download Tax Invoice PDF
                    </Button>
                  )}
                  {(order.paymentMethod ?? 'razorpay') === 'razorpay' &&
                    order.id &&
                    ['pending', 'created', 'failed', 'cancelled'].includes(order.paymentStatus) && (
                      <Button
                        variant="primary"
                        className="min-h-[34px] px-3 text-xs"
                        isLoading={retryPaymentMutation.isPending}
                        onClick={() => retryPaymentMutation.mutate(order.id!)}
                      >
                        Complete / Retry Payment
                      </Button>
                    )}
                </div>
              </div>
            </div>
            {paymentActionError && (
              <div
                role="alert"
                className="mt-3 rounded-btn border border-status-error/30 bg-[#FBEBEC] p-3 text-xs text-status-error"
              >
                {paymentActionError}
              </div>
            )}
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft">
              <h2 className="font-display text-2xl text-ink-primary">Items</h2>
              <ul className="mt-3 divide-y divide-line-subtle text-xs">
                {order.items.map((it) => (
                  <li key={it.id} className="flex justify-between py-2.5">
                    <div>
                      <p className="font-semibold text-sm">{it.productName}</p>
                      <p className="text-ink-secondary">
                        {it.variantLabel} · SKU <code>{it.sku}</code> × {it.quantity}
                      </p>
                    </div>
                    <span className="font-semibold">
                      {formatMoney(it.lineTotal, order.currency)}
                    </span>
                  </li>
                ))}
              </ul>

              <dl className="mt-4 space-y-1.5 border-t border-line-subtle pt-3 text-xs">
                <div className="flex justify-between">
                  <dt className="text-ink-secondary">Subtotal</dt>
                  <dd>{formatMoney(order.subtotalAmount, order.currency)}</dd>
                </div>
                {order.discountAmount > 0 && (
                  <div className="flex justify-between text-status-success">
                    <dt>Discount ({order.couponCode})</dt>
                    <dd>-{formatMoney(order.discountAmount, order.currency)}</dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-ink-secondary">Shipping</dt>
                  <dd>{formatMoney(order.shippingAmount, order.currency)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-secondary">Tax / GST</dt>
                  <dd>{formatMoney(order.taxAmount, order.currency)}</dd>
                </div>
                <div className="flex justify-between border-t border-line-subtle pt-2 text-sm font-semibold">
                  <dt>Total</dt>
                  <dd>{formatMoney(order.totalAmount, order.currency)}</dd>
                </div>
              </dl>
            </div>

            <div className="space-y-6">
              {order.address && (
                <div className="rounded-card border border-line-subtle bg-surface-pearl p-5 text-xs shadow-soft">
                  <h2 className="font-display text-2xl text-ink-primary">
                    Shipping Address Snapshot
                  </h2>
                  <p className="mt-2 font-semibold text-sm">{order.address.recipientName}</p>
                  <p className="text-ink-secondary">{order.address.phone}</p>
                  <p className="mt-1 text-ink-secondary">
                    {order.address.line1}
                    {order.address.line2 ? `, ${order.address.line2}` : ''}, {order.address.city},{' '}
                    {order.address.state} — {order.address.postalCode} ({order.address.countryCode})
                  </p>
                </div>
              )}

              <div className="rounded-card border border-line-subtle bg-surface-pearl p-5 text-xs shadow-soft">
                <h2 className="font-display text-2xl text-ink-primary">
                  Status Timeline &amp; Tracking
                </h2>
                <ul className="mt-3 space-y-2">
                  {order.events.map((ev) => (
                    <li key={ev.id} className="border-l-2 border-brand-burgundy pl-3">
                      <p className="font-semibold">{ev.toStatus}</p>
                      <p className="text-ink-secondary">
                        {new Date(ev.createdAt).toLocaleString('en-IN')}
                        {ev.note ? ` — ${ev.note}` : ''}
                      </p>
                    </li>
                  ))}
                </ul>

                {order.shipments.length > 0 && (
                  <div className="mt-4 border-t border-line-subtle pt-3">
                    <p className="font-semibold">Manual Shipment Records</p>
                    {order.shipments.map((sh) => (
                      <p key={sh.id} className="mt-1 text-ink-secondary">
                        {sh.carrierName || 'Manual courier'} · Tracking:{' '}
                        <code>{sh.trackingNumber || 'Pending'}</code> ({sh.status})
                      </p>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div>
            <Link
              to="/account/orders"
              className="text-xs font-semibold text-brand-burgundy hover:underline"
            >
              ← Back to Order History
            </Link>
          </div>
        </>
      )}
    </section>
  );
}
