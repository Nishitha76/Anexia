import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/Button';
import { EditorialSectionHeader } from '@/components/LuxuryDivider';
import { formatMoney } from '@/lib/adminRules';
import { validateStorefrontCoupon } from '@/services/storefrontService';
import { useCart } from '../context/cartContextValue';

export function CartPage() {
  const { items, subtotal, updateQuantity, removeItem, clearCart } = useCart();
  const [couponCode, setCouponCode] = useState('');
  const [couponResult, setCouponResult] = useState<{
    valid: boolean;
    code: string;
    discountAmount: number;
    reason: string;
  } | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);

  const handleCheckCoupon = async () => {
    if (!couponCode.trim()) return;
    setCheckingCoupon(true);
    try {
      const res = await validateStorefrontCoupon(
        couponCode,
        items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
      );
      setCouponResult(res);
    } catch (err) {
      setCouponResult({
        valid: false,
        code: couponCode,
        discountAmount: 0,
        reason: err instanceof Error ? err.message : 'Unable to validate coupon',
      });
    } finally {
      setCheckingCoupon(false);
    }
  };

  const hasUnavailable = items.some((i) => !i.isAvailable);
  const discount = couponResult?.valid ? couponResult.discountAmount : 0;

  return (
    <section className="mx-auto max-w-container px-4 py-12 sm:px-6 lg:px-10">
      <EditorialSectionHeader
        eyebrow="Shopping Bag"
        title="Your Bag"
        align="left"
        headingLevel="h1"
        action={
          items.length > 0 ? (
            <Button
              variant="secondary"
              className="min-h-[40px] px-4 text-[11px] uppercase tracking-[0.14em]"
              onClick={clearCart}
            >
              Clear Bag
            </Button>
          ) : undefined
        }
      />

      {items.length === 0 ? (
        <div className="mt-8 rounded-card border border-line-subtle bg-surface-pearl p-10 text-center shadow-soft">
          <h2 className="font-display text-2xl text-ink-primary">Your shopping bag is empty</h2>
          <p className="mt-2 text-sm text-ink-secondary">
            Explore our face, body, lip, and gift set collections to get started.
          </p>
          <div className="mt-6">
            <Link to="/shop">
              <Button variant="primary">Browse Products</Button>
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-8 grid gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            {items.map((item) => (
              <div
                key={item.variantId}
                className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-line-subtle bg-surface-pearl p-4 shadow-soft"
              >
                <div className="flex items-center gap-4">
                  <Link
                    to={`/product/${item.productSlug}`}
                    className="h-24 w-20 shrink-0 overflow-hidden rounded border border-line-subtle bg-surface-sand/40"
                  >
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.imageAlt}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs text-ink-secondary">
                        ANEXIA
                      </div>
                    )}
                  </Link>
                  <div>
                    <Link
                      to={`/product/${item.productSlug}`}
                      className="font-display text-xl text-ink-primary hover:text-brand-burgundy"
                    >
                      {item.productName}
                    </Link>
                    <p className="text-xs text-ink-secondary">
                      {item.variantLabel} · SKU <code>{item.sku}</code>
                    </p>
                    <p className="mt-1 text-sm font-semibold">
                      {formatMoney(item.unitPrice, item.currency)}
                    </p>
                    {!item.isAvailable && (
                      <p className="mt-1 text-xs font-semibold text-status-error">
                        Unavailable or out of stock — please remove before checkout.
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <div className="inline-flex items-center rounded-btn border border-line-strong bg-surface-ivory">
                    <button
                      type="button"
                      aria-label={`Decrease ${item.productName}`}
                      onClick={() => updateQuantity(item.variantId, item.quantity - 1)}
                      className="flex h-10 w-10 items-center justify-center hover:bg-surface-sand"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="px-3 text-sm font-semibold">{item.quantity}</span>
                    <button
                      type="button"
                      aria-label={`Increase ${item.productName}`}
                      disabled={!item.isAvailable || item.quantity >= item.maxOrderable}
                      onClick={() => updateQuantity(item.variantId, item.quantity + 1)}
                      className="flex h-10 w-10 items-center justify-center hover:bg-surface-sand disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <p className="min-w-[80px] text-right text-sm font-semibold">
                    {formatMoney(item.unitPrice * item.quantity, item.currency)}
                  </p>

                  <button
                    type="button"
                    aria-label={`Remove ${item.productName}`}
                    onClick={() => removeItem(item.variantId)}
                    className="p-2 text-ink-secondary hover:text-status-error"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <aside className="lg:col-span-4">
            <div className="sticky top-24 space-y-4 rounded-card border border-brand-champagne/40 bg-surface-pearl p-6 shadow-card">
              <h2 className="border-b border-line-subtle pb-3 font-display text-2xl text-brand-burgundy-deep">
                Order Preview
              </h2>

              <div className="flex gap-2">
                <input
                  type="text"
                  aria-label="Coupon code"
                  placeholder="Promo code"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  className="h-10 flex-1 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm uppercase"
                />
                <Button
                  variant="secondary"
                  className="min-h-[40px] px-4 text-xs"
                  isLoading={checkingCoupon}
                  onClick={handleCheckCoupon}
                >
                  Apply
                </Button>
              </div>
              {couponResult && (
                <p
                  className={`text-xs ${couponResult.valid ? 'text-status-success' : 'text-status-error'}`}
                >
                  {couponResult.reason}
                </p>
              )}

              <dl className="space-y-2 border-t border-line-subtle pt-4 text-sm">
                <div className="flex justify-between">
                  <dt className="text-ink-secondary">Provisional Subtotal</dt>
                  <dd>{formatMoney(subtotal)}</dd>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-status-success">
                    <dt>Coupon ({couponResult?.code})</dt>
                    <dd>-{formatMoney(discount)}</dd>
                  </div>
                )}
                <div className="flex justify-between text-xs text-ink-secondary">
                  <dt>Shipping &amp; Tax</dt>
                  <dd>Calculated at checkout</dd>
                </div>
                <div className="flex justify-between border-t border-line-subtle pt-3 font-semibold">
                  <dt>Estimated Total</dt>
                  <dd>{formatMoney(Math.max(0, subtotal - discount))}</dd>
                </div>
              </dl>

              <Link
                to={
                  couponResult?.valid
                    ? `/checkout?coupon=${encodeURIComponent(couponResult.code)}`
                    : '/checkout'
                }
                className="block"
              >
                <Button variant="primary" className="w-full" disabled={hasUnavailable}>
                  Proceed to Checkout
                </Button>
              </Link>
            </div>
          </aside>
        </div>
      )}
    </section>
  );
}
