import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/Button';
import { EditorialSectionHeader } from '@/components/LuxuryDivider';
import { listStorefrontCatalogue } from '@/services/storefrontService';
import { ProductCard } from '../components/ProductCard';

export function QuizPage() {
  const [focus, setFocus] = useState<'face' | 'body' | 'lip' | 'gifts'>('face');
  const [submitted, setSubmitted] = useState(false);

  const categoryMap: Record<typeof focus, string> = {
    face: 'face-care',
    body: 'body-care',
    lip: 'lip-care',
    gifts: 'gift-sets',
  };

  const matchQuery = useQuery({
    queryKey: ['storefront', 'quiz-matches', focus],
    queryFn: () =>
      listStorefrontCatalogue({
        categorySlug: categoryMap[focus],
        inStockOnly: true,
        page: 1,
        pageSize: 4,
      }),
    enabled: submitted,
  });

  return (
    <section className="mx-auto max-w-4xl space-y-8 px-4 py-12 sm:px-6">
      <EditorialSectionHeader
        eyebrow="Guided Discovery"
        title="Skincare Discovery Quiz"
        subtitle="Informational product matching only—not a medical diagnosis or dermatological advice."
        align="left"
        headingLevel="h1"
      />

      <div className="space-y-5 rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft">
        <div>
          <p className="text-sm font-semibold text-ink-primary">
            Which ritual area are you shopping for today?
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {[
              { id: 'face', label: 'Face Care (Serums, Cleansers, Moisturizers)' },
              { id: 'body', label: 'Body Care (Lotions, Oils, Washes)' },
              { id: 'lip', label: 'Lip Care (Lipsticks & Lip Balms)' },
              { id: 'gifts', label: 'Gift Sets & Curated Bundles' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFocus(opt.id as typeof focus)}
                className={`min-h-[48px] rounded-btn border px-4 py-3 text-left text-xs font-semibold transition-colors ${
                  focus === opt.id
                    ? 'border-brand-burgundy bg-brand-burgundy text-ink-on-dark'
                    : 'border-line-strong bg-surface-ivory text-ink-primary hover:bg-surface-sand'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <Button onClick={() => setSubmitted(true)}>Show Discovery Matches</Button>
      </div>

      {submitted && (
        <div>
          <h2 className="font-display text-3xl text-ink-primary">Suggested ANEXIA Essentials</h2>
          {matchQuery.isLoading ? (
            <p className="mt-4 text-sm text-ink-secondary">Checking live active matches...</p>
          ) : (matchQuery.data?.items ?? []).length === 0 ? (
            <p className="mt-4 text-sm text-ink-secondary">
              No active in-stock products are published in this collection yet.
            </p>
          ) : (
            <div className="mt-5 grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-4">
              {(matchQuery.data?.items ?? []).map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
