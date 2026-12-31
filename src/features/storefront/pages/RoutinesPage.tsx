import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Button } from '@/components/Button';
import { EditorialSectionHeader } from '@/components/LuxuryDivider';
import { getStorefrontOverview } from '@/services/storefrontService';

export function RoutinesPage() {
  const overviewQuery = useQuery({
    queryKey: ['storefront', 'overview'],
    queryFn: getStorefrontOverview,
  });
  const categories = (overviewQuery.data?.categories ?? []).filter((c) => !c.parentId);

  return (
    <section className="mx-auto max-w-container space-y-10 px-4 py-12 sm:px-6 lg:px-10">
      <EditorialSectionHeader
        eyebrow="Rituals & Layering"
        title="Morning & Evening Skincare Rituals"
        subtitle="Explore structured Face Care, Body Care, and Lip Care pairings drawn from our live collections—designed for gentle daily consistency without unnecessary complexity."
        align="left"
        headingLevel="h1"
      />

      <div className="grid gap-6 md:grid-cols-3">
        <div className="rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-burgundy">
            Step 1 · Cleanse
          </p>
          <h2 className="mt-2 font-display text-2xl text-ink-primary">Gentle Wash</h2>
          <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
            Begin with a non-stripping cleanser suited to humid mornings or evening removal.
          </p>
          <Link
            to="/category/cleansers"
            className="mt-4 inline-block text-xs font-semibold text-brand-burgundy hover:underline"
          >
            Browse Cleansers
          </Link>
        </div>

        <div className="rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-burgundy">
            Step 2 · Treat
          </p>
          <h2 className="mt-2 font-display text-2xl text-ink-primary">Targeted Serums</h2>
          <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
            Apply concentrated serums on damp skin according to each label&apos;s directions.
          </p>
          <Link
            to="/category/serums"
            className="mt-4 inline-block text-xs font-semibold text-brand-burgundy hover:underline"
          >
            Browse Serums
          </Link>
        </div>

        <div className="rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-burgundy">
            Step 3 · Seal
          </p>
          <h2 className="mt-2 font-display text-2xl text-ink-primary">Moisturize &amp; Nourish</h2>
          <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
            Follow with a moisturizer, face cream, and nourishing lip balm to comfort the barrier.
          </p>
          <Link
            to="/category/moisturizers"
            className="mt-4 inline-block text-xs font-semibold text-brand-burgundy hover:underline"
          >
            Browse Moisturizers
          </Link>
        </div>
      </div>

      {categories.length > 0 && (
        <div className="rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft">
          <h2 className="font-display text-2xl text-ink-primary">Explore by Collection</h2>
          <div className="mt-4 flex flex-wrap gap-3">
            {categories.map((c) => (
              <Link key={c.id} to={`/category/${c.slug}`}>
                <Button variant="secondary" className="min-h-[42px] px-4 text-xs">
                  {c.name}
                </Button>
              </Link>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
