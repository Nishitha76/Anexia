import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { EditorialSectionHeader } from '@/components/LuxuryDivider';
import { getStorefrontOverview } from '@/services/storefrontService';

export function IngredientsPage() {
  const overviewQuery = useQuery({
    queryKey: ['storefront', 'overview'],
    queryFn: getStorefrontOverview,
  });

  const activeProducts = (overviewQuery.data?.featuredProducts ?? []).filter(
    (p) => p.ingredientsFull.trim().length > 0,
  );

  return (
    <section className="mx-auto max-w-container space-y-10 px-4 py-12 sm:px-6 lg:px-10">
      <EditorialSectionHeader
        eyebrow="Transparency Standard"
        title="Ingredient Clarity"
        subtitle="Every active product displays its full ingredient list, directions for use, suitability notes, warnings, and storage guidance on its product detail page—drawn strictly from verified catalogue records."
        align="left"
        headingLevel="h1"
      />

      {activeProducts.length === 0 ? (
        <div className="rounded-card border border-line-subtle bg-surface-pearl p-8 shadow-soft">
          <h2 className="font-display text-2xl text-ink-primary">
            Product Ingredient Profiles Pending Publication
          </h2>
          <p className="mt-2 text-sm text-ink-secondary">
            Ingredient breakdowns appear here automatically as active formulations are published in
            the catalogue.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {activeProducts.map((p) => (
            <article
              key={p.id}
              className="rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft"
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-burgundy-soft">
                {p.categoryName}
              </p>
              <h2 className="mt-1 font-display text-2xl text-ink-primary">{p.name}</h2>
              <p className="mt-2 text-xs leading-relaxed text-ink-secondary">{p.ingredientsFull}</p>
              <Link
                to={`/product/${p.slug}`}
                className="mt-4 inline-block text-xs font-semibold text-brand-burgundy hover:underline"
              >
                View full product sheet
              </Link>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
