import { useQuery } from '@tanstack/react-query';
import { EditorialSectionHeader } from '@/components/LuxuryDivider';
import { formatMoney } from '@/lib/adminRules';
import { getStorefrontOverview } from '@/services/storefrontService';

export function PoliciesPage() {
  const overviewQuery = useQuery({
    queryKey: ['storefront', 'overview'],
    queryFn: getStorefrontOverview,
  });

  const shippingRules = overviewQuery.data?.shippingRules ?? [];

  return (
    <section className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6">
      <EditorialSectionHeader
        eyebrow="Store Information"
        title="Policies & Disclosures"
        align="left"
        headingLevel="h1"
      />

      <div className="space-y-4 rounded-card border border-line-subtle bg-surface-pearl p-6 text-sm leading-relaxed shadow-soft">
        <div>
          <h2 className="font-display text-2xl text-ink-primary">Shipping Policy</h2>
          {shippingRules.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-ink-secondary">
              {shippingRules.map((r) => (
                <li key={r.id}>
                  <strong>{r.zoneName}</strong> ({r.ruleName}):{' '}
                  {formatMoney(r.flatRate, r.currency)}
                  {r.freeShippingThreshold !== null
                    ? ` · Free at or above ${formatMoney(r.freeShippingThreshold, r.currency)}`
                    : ''}
                  {r.handlingNote ? ` — ${r.handlingNote}` : ''}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-xs text-ink-secondary">
              Shipping rules and courier SLAs are pending final configuration in Store Admin.
            </p>
          )}
        </div>

        <div>
          <h2 className="font-display text-2xl text-ink-primary">Payments &amp; Orders</h2>
          <p className="mt-1 text-xs text-ink-secondary">
            Online payment gateways (UPI / cards / net banking) are not integrated yet. Orders
            submitted during this phase are recorded with status <code>pending_confirmation</code>{' '}
            and payment status <code>not_integrated</code>.
          </p>
        </div>

        <div>
          <h2 className="font-display text-2xl text-ink-primary">Returns, Privacy &amp; Terms</h2>
          <p className="mt-1 text-xs text-ink-secondary">
            Approved legal Terms of Service, Privacy Policy, and Return Window rules are pending
            final owner confirmation. For product safety, always review the full ingredients and
            warnings displayed on each product page and perform a patch test prior to first use.
          </p>
        </div>
      </div>
    </section>
  );
}
