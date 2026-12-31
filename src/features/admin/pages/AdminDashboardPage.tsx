import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Button } from '@/components/Button';
import { formatMoney } from '@/lib/adminRules';
import { getDashboardSnapshot } from '@/services/adminService';
import { AdminBadge, AdminPageHeader, AdminStateBox } from '../components/AdminUi';

export function AdminDashboardPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'dashboard'],
    queryFn: getDashboardSnapshot,
  });

  return (
    <div>
      <AdminPageHeader
        title="Overview"
        description="Real-time metrics computed strictly from persisted Supabase rows. Zero fabricated analytics."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/admin/categories">
              <Button variant="secondary" className="min-h-[38px] px-3 text-xs">
                Manage Categories
              </Button>
            </Link>
            <Link to="/admin/products">
              <Button className="min-h-[38px] px-3 text-xs">Add Product</Button>
            </Link>
          </div>
        }
      />

      <AdminStateBox
        isLoading={isLoading}
        error={error instanceof Error ? error : null}
        isEmpty={!data}
        emptyTitle="No metrics available"
      >
        {data && (
          <div className="space-y-8">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-card border border-brand-champagne/35 bg-surface-pearl p-5 shadow-card">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-secondary">
                  Gross Order Value
                </p>
                <p className="mt-2 font-display text-3xl font-medium text-brand-burgundy">
                  {formatMoney(data.metrics.grossOrderValue)}
                </p>
                <p className="mt-1 text-[11px] text-ink-secondary">
                  Excludes cancelled &amp; refunded orders
                </p>
              </div>

              <div className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-card">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-secondary">
                  Net Sales
                </p>
                <p className="mt-2 font-display text-3xl font-medium text-brand-burgundy-deep">
                  {data.metrics.netSales === null
                    ? 'Pending Tax'
                    : formatMoney(data.metrics.netSales)}
                </p>
                <p className="mt-1 text-[11px] text-ink-secondary">
                  Shown only when verified order tax rows exist
                </p>
              </div>

              <div className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-card">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-secondary">
                  Orders &amp; AOV
                </p>
                <p className="mt-2 font-display text-3xl font-medium text-brand-burgundy-deep">
                  {data.metrics.totalOrders} · {formatMoney(data.metrics.aov)}
                </p>
                <p className="mt-1 text-[11px] text-ink-secondary">
                  AOV = Gross Order Value / non-cancelled orders
                </p>
              </div>

              <div className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-card">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-secondary">
                  Catalogue &amp; Stock
                </p>
                <p className="mt-2 font-display text-3xl font-medium text-brand-burgundy-deep">
                  {data.metrics.activeProducts} / {data.metrics.totalProducts}
                </p>
                <p className="mt-1 text-[11px] text-ink-secondary">
                  Low stock: {data.metrics.lowStockCount} · Out: {data.metrics.outOfStockCount} ·
                  Pending fulfilment: {data.metrics.pendingFulfilmentCount}
                </p>
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="font-display text-2xl text-ink-primary">Recent Orders</h2>
                  <Link
                    to="/admin/orders"
                    className="text-xs font-semibold text-brand-burgundy hover:underline"
                  >
                    View all
                  </Link>
                </div>
                {data.recentOrders.length === 0 ? (
                  <p className="text-sm text-ink-secondary">No persisted orders yet.</p>
                ) : (
                  <ul className="divide-y divide-line-subtle text-sm">
                    {data.recentOrders.map((o) => (
                      <li key={o.id} className="flex items-center justify-between py-2.5">
                        <div>
                          <p className="font-semibold">{o.orderNumber}</p>
                          <p className="text-xs text-ink-secondary">{o.customerNameSnapshot}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold">{formatMoney(o.totalAmount, o.currency)}</p>
                          <AdminBadge tone="burgundy">{o.orderStatus}</AdminBadge>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="font-display text-2xl text-ink-primary">Recent Stock Movements</h2>
                  <Link
                    to="/admin/inventory"
                    className="text-xs font-semibold text-brand-burgundy hover:underline"
                  >
                    Manage stock
                  </Link>
                </div>
                {data.recentMovements.length === 0 ? (
                  <p className="text-sm text-ink-secondary">No inventory movements recorded yet.</p>
                ) : (
                  <ul className="divide-y divide-line-subtle text-sm">
                    {data.recentMovements.map((m) => (
                      <li key={m.id} className="flex items-center justify-between py-2.5">
                        <div>
                          <p className="font-semibold">{m.sku}</p>
                          <p className="text-xs text-ink-secondary">
                            {m.productName} · {m.movementType}
                          </p>
                        </div>
                        <AdminBadge tone={m.quantityDelta > 0 ? 'success' : 'warning'}>
                          {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta} (bal:{' '}
                          {m.balanceAfter})
                        </AdminBadge>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}
      </AdminStateBox>
    </div>
  );
}
