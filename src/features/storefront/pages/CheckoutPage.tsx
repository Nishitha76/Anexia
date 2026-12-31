import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { Button } from '@/components/Button';
import { formatMoney } from '@/lib/adminRules';
import { customerAddressSchema } from '@/lib/storefrontValidators';
import {
  listCustomerAddresses,
  previewCustomerCheckout,
  saveCustomerAddress,
} from '@/services/customerAccountService';
import {
  createRazorpayOrderSession,
  getPublicPaymentConfig,
  openRazorpayStandardCheckout,
  placeCodOrder,
  verifyRazorpayPayment,
} from '@/services/paymentService';
import { useCart } from '../context/cartContextValue';
import { useCustomer } from '../context/customerContextValue';

type AddressValues = z.output<typeof customerAddressSchema>;

export function CheckoutPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { customer, isLoading: authLoading } = useCustomer();
  const { items, refreshCart } = useCart();

  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [showNewAddress, setShowNewAddress] = useState(false);
  const [couponInput, setCouponInput] = useState(searchParams.get('coupon') ?? '');
  const [appliedCoupon, setAppliedCoupon] = useState(searchParams.get('coupon') ?? '');
  const [idempotencyKey] = useState(() =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `ord-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [pendingRetryOrder, setPendingRetryOrder] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'razorpay' | 'cod'>('razorpay');

  const paymentConfigQuery = useQuery({
    queryKey: ['public-payment-config'],
    queryFn: getPublicPaymentConfig,
  });

  useEffect(() => {
    const cfg = paymentConfigQuery.data;
    if (cfg && !cfg.razorpayConfigured && cfg.codEnabled) {
      setPaymentMethod('cod');
    }
  }, [paymentConfigQuery.data]);

  const addressesQuery = useQuery({
    queryKey: ['storefront', 'addresses', customer?.customerId],
    queryFn: listCustomerAddresses,
    enabled: Boolean(customer),
  });

  useEffect(() => {
    const addrs = addressesQuery.data ?? [];
    if (addrs.length > 0 && !selectedAddressId) {
      const def = addrs.find((a) => a.isDefault) ?? addrs[0];
      setSelectedAddressId(def.id);
    }
  }, [addressesQuery.data, selectedAddressId]);

  const previewQuery = useQuery({
    queryKey: [
      'storefront',
      'checkout-preview',
      customer?.customerId,
      selectedAddressId,
      appliedCoupon,
      items.map((i) => `${i.variantId}:${i.quantity}`).join(','),
    ],
    queryFn: () =>
      previewCustomerCheckout({
        addressId: selectedAddressId || undefined,
        couponCode: appliedCoupon || undefined,
      }),
    enabled: Boolean(customer),
  });

  const addrForm = useForm({
    resolver: zodResolver(customerAddressSchema),
    defaultValues: {
      label: 'Home',
      recipientName: customer?.fullName ?? '',
      phone: customer?.phone ?? '',
      line1: '',
      line2: '',
      city: '',
      state: '',
      postalCode: '',
      isDefault: true,
    },
  });

  const addAddressMutation = useMutation({
    mutationFn: (v: AddressValues) => {
      if (!customer) throw new Error('Sign in required');
      return saveCustomerAddress(customer.customerId, {
        label: v.label,
        recipientName: v.recipientName,
        phone: v.phone,
        line1: v.line1,
        line2: v.line2 ?? '',
        city: v.city,
        state: v.state,
        postalCode: v.postalCode,
        isDefault: v.isDefault,
      });
    },
    onSuccess: async () => {
      setShowNewAddress(false);
      addrForm.reset();
      await queryClient.invalidateQueries({ queryKey: ['storefront', 'addresses'] });
    },
    onError: (err) =>
      setCheckoutError(err instanceof Error ? err.message : 'Unable to save address'),
  });

  const placeOrderMutation = useMutation({
    mutationFn: async (): Promise<{ orderNumber: string }> => {
      if (!selectedAddressId) {
        throw new Error('Select or add a delivery address before placing your order.');
      }
      if (paymentMethod === 'cod') {
        const codRes = await placeCodOrder({
          addressId: selectedAddressId,
          couponCode: previewQuery.data?.couponCode ?? undefined,
          idempotencyKey,
        });
        return { orderNumber: codRes.orderNumber };
      }

      const session = await createRazorpayOrderSession({
        addressId: selectedAddressId,
        couponCode: previewQuery.data?.couponCode ?? undefined,
        idempotencyKey,
      });

      try {
        const rzpSuccess = await openRazorpayStandardCheckout(session);
        const verified = await verifyRazorpayPayment({
          orderId: session.orderId,
          razorpayOrderId: rzpSuccess.razorpay_order_id,
          razorpayPaymentId: rzpSuccess.razorpay_payment_id,
          razorpaySignature: rzpSuccess.razorpay_signature,
        });
        return { orderNumber: verified.orderNumber || session.orderNumber };
      } catch (err) {
        setPendingRetryOrder(session.orderNumber);
        throw err;
      }
    },
    onSuccess: async (res) => {
      setCheckoutError(null);
      setPendingRetryOrder(null);
      await refreshCart();
      queryClient.invalidateQueries({ queryKey: ['storefront', 'orders'] });
      navigate(`/order-confirmation/${res.orderNumber}`, { replace: true });
    },
    onError: (err) => setCheckoutError(err instanceof Error ? err.message : 'Payment failed'),
  });

  if (authLoading) {
    return (
      <section className="mx-auto max-w-container px-4 py-16 text-sm text-ink-secondary sm:px-6 lg:px-10">
        Verifying session...
      </section>
    );
  }

  if (!customer) {
    return (
      <section className="mx-auto max-w-xl px-4 py-16 text-center sm:px-6">
        <div className="rounded-card border border-line-subtle bg-surface-pearl p-8 shadow-soft">
          <h1 className="font-display text-3xl text-ink-primary">Sign In to Checkout</h1>
          <p className="mt-2 text-sm text-ink-secondary">
            Customer authentication ensures your delivery addresses, server-verified cart, and order
            records remain strictly private to your account.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link to="/login?redirect=%2Fcheckout">
              <Button variant="primary">Sign In</Button>
            </Link>
            <Link to="/register?redirect=%2Fcheckout">
              <Button variant="secondary">Create Account</Button>
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const preview = previewQuery.data;
  const previewItems = preview?.items ?? [];
  const addresses = addressesQuery.data ?? [];

  if (!previewQuery.isLoading && previewItems.length === 0) {
    return (
      <section className="mx-auto max-w-xl px-4 py-16 text-center sm:px-6">
        <h1 className="font-display text-4xl text-ink-primary">Your bag is empty</h1>
        <p className="mt-2 text-sm text-ink-secondary">
          Add an active product to your bag before checking out.
        </p>
        <div className="mt-6">
          <Link to="/shop">
            <Button variant="primary">Browse Products</Button>
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-container px-4 py-12 sm:px-6 lg:px-10">
      <div className="border-b border-line-subtle pb-4">
        <p className="text-xs font-medium uppercase tracking-wider text-ink-secondary">
          ANEXIA Secure Checkout
        </p>
        <h1 className="mt-1 text-3xl font-semibold text-ink-primary">Review &amp; Place Order</h1>
      </div>

      {checkoutError && (
        <div
          role="alert"
          className="mt-4 rounded-btn border border-status-error/30 bg-[#FBEBEC] p-3 text-xs text-status-error"
        >
          <span>{checkoutError}</span>
          {pendingRetryOrder && (
            <span className="ml-2">
              <Link to={`/account/orders/${pendingRetryOrder}`} className="font-semibold underline">
                Retry payment on order {pendingRetryOrder}
              </Link>
            </span>
          )}
        </div>
      )}

      {preview?.hasUnavailableItems && (
        <div
          role="alert"
          className="mt-4 rounded-btn border border-status-error/30 bg-[#FBEBEC] p-3 text-xs text-status-error"
        >
          One or more items in your bag are out of stock or inactive. Return to{' '}
          <Link to="/cart" className="font-semibold underline">
            Your Bag
          </Link>{' '}
          to adjust quantities before placing your order.
        </div>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          {/* Delivery Address */}
          <div className="rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-card">
            <div className="flex items-center justify-between border-b border-line-subtle pb-3">
              <h2 className="font-display text-2xl font-medium text-brand-burgundy-deep">
                1. Delivery Address
              </h2>
              <button
                type="button"
                onClick={() => setShowNewAddress((v) => !v)}
                className="text-xs font-semibold text-brand-burgundy hover:underline"
              >
                {showNewAddress ? 'Close Form' : '+ Add Address'}
              </button>
            </div>

            {addresses.length > 0 && (
              <div className="mt-4 space-y-2.5">
                {addresses.map((addr) => (
                  <label
                    key={addr.id}
                    className={`flex cursor-pointer items-start gap-3 rounded-btn border p-3 text-xs ${
                      selectedAddressId === addr.id
                        ? 'border-brand-burgundy bg-surface-ivory'
                        : 'border-line-subtle'
                    }`}
                  >
                    <input
                      type="radio"
                      name="checkout-address"
                      value={addr.id}
                      checked={selectedAddressId === addr.id}
                      onChange={() => setSelectedAddressId(addr.id)}
                      className="mt-1"
                    />
                    <div>
                      <p className="font-semibold text-ink-primary">
                        {addr.label} · {addr.recipientName} ({addr.phone})
                      </p>
                      <p className="text-ink-secondary">
                        {addr.line1}
                        {addr.line2 ? `, ${addr.line2}` : ''}, {addr.city}, {addr.state} —{' '}
                        {addr.postalCode}
                      </p>
                    </div>
                  </label>
                ))}
              </div>
            )}

            {(showNewAddress || addresses.length === 0) && (
              <form
                onSubmit={addrForm.handleSubmit((v) => addAddressMutation.mutate(v))}
                className="mt-4 grid gap-3 border-t border-line-subtle pt-4 sm:grid-cols-2"
                noValidate
              >
                <div>
                  <label htmlFor="chk-label" className="block text-xs font-semibold">
                    Label *
                  </label>
                  <input
                    id="chk-label"
                    {...addrForm.register('label')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                  {addrForm.formState.errors.label && (
                    <p className="mt-1 text-xs text-status-error">
                      {addrForm.formState.errors.label.message}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="chk-recip" className="block text-xs font-semibold">
                    Recipient Name *
                  </label>
                  <input
                    id="chk-recip"
                    {...addrForm.register('recipientName')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                  {addrForm.formState.errors.recipientName && (
                    <p className="mt-1 text-xs text-status-error">
                      {addrForm.formState.errors.recipientName.message}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="chk-phone" className="block text-xs font-semibold">
                    Mobile Number *
                  </label>
                  <input
                    id="chk-phone"
                    {...addrForm.register('phone')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                  {addrForm.formState.errors.phone && (
                    <p className="mt-1 text-xs text-status-error">
                      {addrForm.formState.errors.phone.message}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="chk-pin" className="block text-xs font-semibold">
                    PIN Code *
                  </label>
                  <input
                    id="chk-pin"
                    {...addrForm.register('postalCode')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                  {addrForm.formState.errors.postalCode && (
                    <p className="mt-1 text-xs text-status-error">
                      {addrForm.formState.errors.postalCode.message}
                    </p>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="chk-l1" className="block text-xs font-semibold">
                    Address Line 1 *
                  </label>
                  <input
                    id="chk-l1"
                    {...addrForm.register('line1')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                  {addrForm.formState.errors.line1 && (
                    <p className="mt-1 text-xs text-status-error">
                      {addrForm.formState.errors.line1.message}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="chk-city" className="block text-xs font-semibold">
                    City *
                  </label>
                  <input
                    id="chk-city"
                    {...addrForm.register('city')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                  {addrForm.formState.errors.city && (
                    <p className="mt-1 text-xs text-status-error">
                      {addrForm.formState.errors.city.message}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="chk-state" className="block text-xs font-semibold">
                    State *
                  </label>
                  <input
                    id="chk-state"
                    {...addrForm.register('state')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                  {addrForm.formState.errors.state && (
                    <p className="mt-1 text-xs text-status-error">
                      {addrForm.formState.errors.state.message}
                    </p>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" isLoading={addAddressMutation.isPending}>
                    Save &amp; Use Address
                  </Button>
                </div>
              </form>
            )}
          </div>

          {/* Payment Method Selection */}
          <div className="rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-card">
            <h2 className="border-b border-line-subtle pb-3 font-display text-2xl font-medium text-brand-burgundy-deep">
              2. Payment Method
            </h2>
            {preview?.pincodeServiceable === false && (
              <div
                role="alert"
                className="mt-3 rounded-btn border border-status-error/30 bg-[#FBEBEC] p-3 text-xs text-status-error"
              >
                {preview.pincodeMessage || 'Selected PIN code is currently unserviceable.'}
              </div>
            )}
            {preview?.pincodeServiceable !== false && preview?.pincodeMessage && (
              <p className="mt-2 text-xs text-status-success">{preview.pincodeMessage}</p>
            )}

            <div className="mt-4 space-y-3 text-xs">
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-btn border p-3.5 ${
                  paymentMethod === 'razorpay'
                    ? 'border-brand-burgundy bg-surface-ivory'
                    : 'border-line-subtle'
                }`}
              >
                <input
                  type="radio"
                  name="checkout-payment-method"
                  value="razorpay"
                  checked={paymentMethod === 'razorpay'}
                  onChange={() => setPaymentMethod('razorpay')}
                  className="mt-0.5"
                />
                <div className="flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink-primary">
                      Pay Online via Razorpay (UPI / Cards / Netbanking / Wallets)
                    </span>
                    {paymentConfigQuery.data?.razorpayConfigured && (
                      <span className="rounded-pill bg-surface-sand px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand-burgundy">
                        {paymentConfigQuery.data.gatewayMode === 'test' ? 'Test Mode' : 'Live'}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-ink-secondary">
                    {paymentConfigQuery.data?.razorpayConfigured
                      ? 'Stock is held while you complete Razorpay checkout. Verified payment capture issues your invoice automatically.'
                      : 'Online payments are awaiting Razorpay gateway activation in Admin -> Payments & Gateways.'}
                  </p>
                </div>
              </label>

              {paymentConfigQuery.data?.codEnabled && (
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-btn border p-3.5 ${
                    paymentMethod === 'cod'
                      ? 'border-brand-burgundy bg-surface-ivory'
                      : 'border-line-subtle'
                  }`}
                >
                  <input
                    type="radio"
                    name="checkout-payment-method"
                    value="cod"
                    checked={paymentMethod === 'cod'}
                    disabled={preview?.codAllowedForAddress === false}
                    onChange={() => setPaymentMethod('cod')}
                    className="mt-0.5"
                  />
                  <div>
                    <p className="font-semibold text-ink-primary">
                      Cash on Delivery (COD)
                      {paymentConfigQuery.data.codFeeInr > 0
                        ? ` (+${formatMoney(paymentConfigQuery.data.codFeeInr)} handling fee)`
                        : ''}
                    </p>
                    <p className="mt-1 text-ink-secondary">
                      {preview?.codAllowedForAddress === false
                        ? 'COD is not available for the selected PIN code.'
                        : 'Pay upon delivery. Orders are confirmed immediately subject to COD limits.'}
                    </p>
                  </div>
                </label>
              )}
            </div>
          </div>
        </div>

        {/* Authoritative Server Summary */}
        <aside className="lg:col-span-5">
          <div className="sticky top-24 space-y-4 rounded-card border border-brand-champagne/45 bg-surface-pearl p-6 shadow-card">
            <h2 className="border-b border-line-subtle pb-3 font-display text-2xl font-medium text-brand-burgundy-deep">
              Server-Verified Summary
            </h2>

            <ul className="divide-y divide-line-subtle text-xs">
              {previewItems.map((it) => (
                <li key={it.variantId} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="font-semibold text-ink-primary">{it.productName}</p>
                    <p className="text-ink-secondary">
                      {it.variantLabel} × {it.quantity}
                    </p>
                  </div>
                  <span className="font-semibold">{formatMoney(it.lineTotal)}</span>
                </li>
              ))}
            </ul>

            <div className="flex gap-2 border-t border-line-subtle pt-4">
              <input
                type="text"
                aria-label="Coupon code"
                placeholder="Coupon code"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                className="h-10 flex-1 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm uppercase"
              />
              <Button
                variant="secondary"
                className="min-h-[40px] px-4 text-xs"
                onClick={() => setAppliedCoupon(couponInput.trim().toUpperCase())}
              >
                Apply
              </Button>
            </div>
            {preview?.couponReason && appliedCoupon && (
              <p
                className={`text-xs ${preview.couponValid ? 'text-status-success' : 'text-status-error'}`}
              >
                {preview.couponReason}
              </p>
            )}

            {preview && (
              <dl className="space-y-2 border-t border-line-subtle pt-4 text-sm">
                <div className="flex justify-between">
                  <dt className="text-ink-secondary">Subtotal</dt>
                  <dd>{formatMoney(preview.subtotal)}</dd>
                </div>
                {preview.discount > 0 && (
                  <div className="flex justify-between text-status-success">
                    <dt>Discount ({preview.couponCode})</dt>
                    <dd>-{formatMoney(preview.discount)}</dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-ink-secondary">Shipping</dt>
                  <dd>{preview.shipping === 0 ? '₹0' : formatMoney(preview.shipping)}</dd>
                </div>
                <p className="text-[11px] text-ink-secondary">{preview.shippingNote}</p>

                {preview.taxConfigured && preview.taxLines.length > 0 ? (
                  preview.taxLines.map((tl, idx) => (
                    <div
                      key={`${tl.componentCode}-${idx}`}
                      className="flex justify-between text-xs"
                    >
                      <dt className="text-ink-secondary">
                        {tl.componentCode} (
                        {preview.taxPricingMode === 'inclusive'
                          ? 'incl. in price'
                          : `${tl.ratePercent > 0 ? `${tl.ratePercent}%` : 'GST'}`}
                        )
                      </dt>
                      <dd>{formatMoney(tl.taxAmount)}</dd>
                    </div>
                  ))
                ) : (
                  <div className="flex justify-between text-xs text-ink-secondary">
                    <dt>GST / Tax (not charged — awaiting GST verification)</dt>
                    <dd>{formatMoney(preview.tax)}</dd>
                  </div>
                )}

                <div className="flex justify-between border-t border-line-subtle pt-3 font-semibold text-base">
                  <dt>Order Total</dt>
                  <dd>{formatMoney(preview.total)}</dd>
                </div>
              </dl>
            )}

            <Button
              variant="primary"
              className="min-h-[48px] w-full"
              isLoading={placeOrderMutation.isPending}
              disabled={
                !selectedAddressId ||
                previewQuery.isLoading ||
                Boolean(preview?.hasUnavailableItems) ||
                preview?.pincodeServiceable === false ||
                (paymentMethod === 'razorpay' && !paymentConfigQuery.data?.razorpayConfigured) ||
                (paymentMethod === 'cod' &&
                  (!paymentConfigQuery.data?.codEnabled || preview?.codAllowedForAddress === false))
              }
              onClick={() => placeOrderMutation.mutate()}
            >
              {paymentMethod === 'cod'
                ? `Place COD Order (${formatMoney((preview?.total ?? 0) + (paymentConfigQuery.data?.codFeeInr ?? 0))})`
                : paymentConfigQuery.data?.razorpayConfigured
                  ? `Pay ${formatMoney(preview?.total ?? 0)} with Razorpay`
                  : 'Online Payment Awaiting Activation'}
            </Button>
          </div>
        </aside>
      </div>
    </section>
  );
}
