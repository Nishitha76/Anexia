import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@/components/Button';
import { bannerSchema, contentPostSchema } from '@/lib/adminValidators';
import {
  createBanner,
  createContentPost,
  deleteBanner,
  listBanners,
  listContentPosts,
  updateContentStatus,
} from '@/services/adminService';
import { useAdminAuth } from '../adminAuthContextValue';
import {
  AdminBadge,
  AdminPageHeader,
  AdminStateBox,
  ConfirmActionModal,
} from '../components/AdminUi';

type BannerValues = z.output<typeof bannerSchema>;
type PostValues = z.output<typeof contentPostSchema>;

export function AdminContentPage() {
  const { user } = useAdminAuth();
  const queryClient = useQueryClient();
  const [deleteBannerId, setDeleteBannerId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const bannersQuery = useQuery({ queryKey: ['admin', 'banners'], queryFn: listBanners });
  const postsQuery = useQuery({ queryKey: ['admin', 'content-posts'], queryFn: listContentPosts });

  const bannerForm = useForm({
    resolver: zodResolver(bannerSchema),
    defaultValues: { slot: 'hero', sortOrder: 0, isActive: true },
  });
  const postForm = useForm({
    resolver: zodResolver(contentPostSchema),
    defaultValues: { categoryLabel: 'Journal', status: 'draft' },
  });

  const bannerMutation = useMutation({
    mutationFn: (v: BannerValues) => createBanner(v, user?.email ?? 'admin'),
    onSuccess: () => {
      setErrorMsg(null);
      bannerForm.reset();
      queryClient.invalidateQueries({ queryKey: ['admin', 'banners'] });
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Save failed'),
  });

  const deleteBannerMutation = useMutation({
    mutationFn: (id: string) => deleteBanner(id, user?.email ?? 'admin'),
    onSuccess: () => {
      setDeleteBannerId(null);
      queryClient.invalidateQueries({ queryKey: ['admin', 'banners'] });
    },
  });

  const postMutation = useMutation({
    mutationFn: (v: PostValues) => createContentPost(v, user?.email ?? 'admin'),
    onSuccess: () => {
      setErrorMsg(null);
      postForm.reset();
      queryClient.invalidateQueries({ queryKey: ['admin', 'content-posts'] });
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Save failed'),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'draft' | 'published' | 'archived' }) =>
      updateContentStatus(id, status, user?.email ?? 'admin'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'content-posts'] }),
  });

  return (
    <div className="space-y-10">
      <AdminPageHeader
        title="Homepage Banners & Content"
        description="Manage homepage banners and editorial journal articles backed by Supabase."
      />

      {errorMsg && (
        <div role="alert" className="rounded-btn bg-[#FBEBEC] p-3 text-xs text-status-error">
          {errorMsg}
        </div>
      )}

      <section className="space-y-4">
        <h2 className="font-display text-2xl">Homepage Banners</h2>
        <form
          onSubmit={bannerForm.handleSubmit((v) => bannerMutation.mutate(v))}
          className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft"
        >
          <div className="grid gap-4 md:grid-cols-3">
            <select
              aria-label="Banner slot"
              {...bannerForm.register('slot')}
              className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            >
              <option value="announcement">Announcement</option>
              <option value="hero">Hero</option>
              <option value="editorial_story">Editorial Story</option>
              <option value="ingredient_spotlight">Ingredient Spotlight</option>
            </select>
            <input
              placeholder="Title"
              {...bannerForm.register('title')}
              className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
            <Button type="submit" isLoading={bannerMutation.isPending}>
              Add Banner
            </Button>
          </div>
        </form>

        <AdminStateBox
          isLoading={bannersQuery.isLoading}
          error={bannersQuery.error instanceof Error ? bannersQuery.error : null}
          isEmpty={(bannersQuery.data ?? []).length === 0}
          emptyTitle="No banners yet"
        >
          <div className="grid gap-3 md:grid-cols-2">
            {(bannersQuery.data ?? []).map((b) => (
              <div
                key={b.id}
                className="flex items-start justify-between rounded-card border border-line-subtle bg-surface-pearl p-4"
              >
                <div>
                  <AdminBadge tone="burgundy">{b.slot}</AdminBadge>
                  <p className="mt-2 font-semibold">{b.title}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteBannerId(b.id)}
                  className="text-xs font-semibold text-status-error hover:underline"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </AdminStateBox>
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-2xl">Pages &amp; Blog Posts</h2>
        <form
          onSubmit={postForm.handleSubmit((v) => postMutation.mutate(v))}
          className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft"
        >
          <div className="grid gap-4 md:grid-cols-2">
            <input
              placeholder="Article Title"
              {...postForm.register('title')}
              className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
            <input
              placeholder="slug-url"
              {...postForm.register('slug')}
              className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
            <input
              placeholder="Excerpt"
              {...postForm.register('excerpt')}
              className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm md:col-span-2"
            />
            <textarea
              rows={3}
              placeholder="Article markdown content..."
              {...postForm.register('bodyMarkdown')}
              className="rounded-btn border border-line-strong bg-surface-ivory p-3 text-sm md:col-span-2"
            />
          </div>
          <div className="mt-4 flex justify-end">
            <Button type="submit" isLoading={postMutation.isPending}>
              Save Draft Post
            </Button>
          </div>
        </form>

        <AdminStateBox
          isLoading={postsQuery.isLoading}
          error={postsQuery.error instanceof Error ? postsQuery.error : null}
          isEmpty={(postsQuery.data ?? []).length === 0}
          emptyTitle="No content posts yet"
        >
          <div className="space-y-3">
            {(postsQuery.data ?? []).map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line-subtle bg-surface-pearl p-4"
              >
                <div>
                  <p className="font-semibold">{p.title}</p>
                  <p className="text-xs text-ink-secondary">{p.excerpt}</p>
                </div>
                <div className="flex items-center gap-3">
                  <AdminBadge tone={p.status === 'published' ? 'success' : 'neutral'}>
                    {p.status}
                  </AdminBadge>
                  {p.status !== 'published' && (
                    <button
                      type="button"
                      onClick={() => statusMutation.mutate({ id: p.id, status: 'published' })}
                      className="text-xs font-semibold text-brand-burgundy hover:underline"
                    >
                      Publish
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </AdminStateBox>
      </section>

      <ConfirmActionModal
        open={Boolean(deleteBannerId)}
        title="Remove banner?"
        message="This banner record will be removed from homepage_banners."
        confirmLabel="Remove"
        isPending={deleteBannerMutation.isPending}
        onCancel={() => setDeleteBannerId(null)}
        onConfirm={() => {
          if (deleteBannerId) deleteBannerMutation.mutate(deleteBannerId);
        }}
      />
    </div>
  );
}
