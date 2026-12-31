import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/Button';
import { formatMoney } from '@/lib/adminRules';
import { useCart } from '../context/cartContextValue';

export function CartDrawer() {
  const { items, isDrawerOpen, totalCount, subtotal, closeDrawer, updateQuantity, removeItem } =
    useCart();

  useEffect(() => {
    if (!isDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDrawer();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isDrawerOpen, closeDrawer]);

  if (!isDrawerOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Shopping bag"
        className="flex h-full w-full max-w-md flex-col border-l border-line-subtle bg-surface-pearl shadow-overlay"
      >
        <div className="flex items-center justify-between border-b border-line-subtle px-6 py-4">
          <h2 className="text-lg font-semibold text-ink-primary">Your Bag ({totalCount})</h2>
          <button
            type="button"
            aria-label="Close shopping bag"
            onClick={closeDrawer}
            className="flex h-9 w-9 items-center justify-center rounded-btn text-ink-primary hover:bg-surface-sand"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {items.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-lg font-semibold text-ink-primary">Your bag is empty</p>
              <p className="mt-2 text-sm text-ink-secondary">
                Explore ANEXIA skincare and beauty essentials to get started.
              </p>
              <div className="mt-6">
                <Link to="/shop" onClick={closeDrawer}>
                  <Button variant="primary">Browse Products</Button>
                </Link>
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-line-subtle">
              {items.map((item) => (
                <li key={item.variantId} className="flex gap-3 py-4">
                  <Link
                    to={`/product/${item.productSlug}`}
                    onClick={closeDrawer}
                    className="h-20 w-16 shrink-0 overflow-hidden rounded border border-line-subtle bg-surface-sand"
                  >
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.imageAlt}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[10px] font-medium text-ink-secondary">
                        ANEXIA
                      </div>
                    )}
                  </Link>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <Link
                          to={`/product/${item.productSlug}`}
                          onClick={closeDrawer}
                          className="text-sm font-semibold text-ink-primary hover:underline"
                        >
                          {item.productName}
                        </Link>
                        <p className="text-xs text-ink-secondary">
                          {item.variantLabel} · {formatMoney(item.unitPrice, item.currency)}
                        </p>
                        {!item.isAvailable && (
                          <p className="mt-1 text-xs font-medium text-status-error">
                            Currently unavailable / out of stock
                          </p>
                        )}
                      </div>
                      <p className="text-sm font-semibold text-ink-primary">
                        {formatMoney(item.unitPrice * item.quantity, item.currency)}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-between">
                      <div className="inline-flex items-center rounded-btn border border-line-strong bg-surface-ivory">
                        <button
                          type="button"
                          aria-label={`Decrease quantity for ${item.productName}`}
                          onClick={() => updateQuantity(item.variantId, item.quantity - 1)}
                          className="flex h-8 w-8 items-center justify-center text-ink-primary hover:bg-surface-sand"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="px-3 text-xs font-semibold">{item.quantity}</span>
                        <button
                          type="button"
                          aria-label={`Increase quantity for ${item.productName}`}
                          disabled={!item.isAvailable || item.quantity >= item.maxOrderable}
                          onClick={() => updateQuantity(item.variantId, item.quantity + 1)}
                          className="flex h-8 w-8 items-center justify-center text-ink-primary hover:bg-surface-sand disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <button
                        type="button"
                        aria-label={`Remove ${item.productName} from bag`}
                        onClick={() => removeItem(item.variantId)}
                        className="flex h-8 items-center gap-1 px-2 text-xs text-ink-secondary hover:text-status-error"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Remove
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {items.length > 0 && (
          <div className="space-y-3 border-t border-line-subtle bg-surface-ivory px-6 py-5">
            <div className="flex items-center justify-between text-sm">
              <span className="text-ink-secondary">Provisional Subtotal</span>
              <span className="font-semibold text-ink-primary">{formatMoney(subtotal)}</span>
            </div>
            <p className="text-xs text-ink-secondary">
              Coupons, shipping, and applicable tax are verified server-side at checkout.
            </p>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <Link to="/cart" onClick={closeDrawer}>
                <Button variant="secondary" className="w-full">
                  View Bag
                </Button>
              </Link>
              <Link to="/checkout" onClick={closeDrawer}>
                <Button variant="primary" className="w-full">
                  Checkout
                </Button>
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
