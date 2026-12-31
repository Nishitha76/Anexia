import { useQuery } from '@tanstack/react-query';
import { EditorialSectionHeader } from '@/components/LuxuryDivider';
import { listPublishedContentPosts, resolveStorageMediaUrl } from '@/services/storefrontService';

export function JournalPage() {
  const postsQuery = useQuery({
    queryKey: ['storefront', 'journal'],
    queryFn: listPublishedContentPosts,
  });

  const posts = postsQuery.data ?? [];

  return (
    <section className="mx-auto max-w-container space-y-10 px-4 py-12 sm:px-6 lg:px-10">
      <EditorialSectionHeader
        eyebrow="Editorial"
        title="ANEXIA Journal"
        subtitle="Skincare education, formulation notes, and seasonal routine reflections published from our CMS."
        align="left"
        headingLevel="h1"
      />

      {postsQuery.isLoading ? (
        <p className="text-sm text-ink-secondary">Loading published articles...</p>
      ) : posts.length === 0 ? (
        <div className="rounded-card border border-line-subtle bg-surface-pearl p-8 shadow-soft">
          <h2 className="font-display text-2xl text-ink-primary">No published articles yet</h2>
          <p className="mt-2 text-sm text-ink-secondary">
            Articles published in the Admin Panel (&ldquo;Banners &amp; Blog&rdquo;) will appear
            here.
          </p>
        </div>
      ) : (
        <div className="grid gap-8 md:grid-cols-2">
          {posts.map((post) => (
            <article
              key={post.id}
              className="overflow-hidden rounded-card border border-line-subtle bg-surface-pearl shadow-soft"
            >
              {post.coverImagePath && (
                <img
                  src={resolveStorageMediaUrl('content-media', post.coverImagePath)}
                  alt={post.coverImageAlt || post.title}
                  loading="lazy"
                  className="aspect-[16/9] w-full object-cover"
                />
              )}
              <div className="p-6">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-burgundy-soft">
                  {post.categoryLabel} · {post.authorName}
                </p>
                <h2 className="mt-1 font-display text-3xl text-ink-primary">{post.title}</h2>
                <p className="mt-2 text-sm text-ink-secondary">{post.excerpt}</p>
                <p className="mt-4 whitespace-pre-line text-xs leading-relaxed text-ink-primary">
                  {post.bodyMarkdown}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
