import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/Button';
import { listReviews, moderateReview } from '@/services/adminService';
import { useAdminAuth } from '../adminAuthContextValue';
import { AdminBadge, AdminPageHeader, AdminStateBox } from '../components/AdminUi';

export function AdminReviewsPage() {
  const { user } = useAdminAuth();
  const queryClient = useQueryClient();
  const reviewsQuery = useQuery({ queryKey: ['admin', 'reviews'], queryFn: listReviews });

  const modMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'approved' | 'rejected' }) =>
      moderateReview(id, status, user?.email ?? 'admin'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'reviews'] }),
  });

  return (
    <div>
      <AdminPageHeader
        title="Review Moderation"
        description="Approve or reject customer-submitted product reviews. Zero fabricated reviews."
      />

      <AdminStateBox
        isLoading={reviewsQuery.isLoading}
        error={reviewsQuery.error instanceof Error ? reviewsQuery.error : null}
        isEmpty={(reviewsQuery.data ?? []).length === 0}
        emptyTitle="No customer reviews yet"
      >
        <div className="space-y-4">
          {(reviewsQuery.data ?? []).map((rev) => (
            <div
              key={rev.id}
              className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-brand-burgundy-soft">
                    {rev.productName} · {rev.rating} / 5
                  </p>
                  <h2 className="mt-1 font-display text-2xl">{rev.title}</h2>
                  <p className="mt-1 text-sm text-ink-secondary">{rev.body}</p>
                  <p className="mt-2 text-xs text-ink-secondary">By {rev.authorName}</p>
                </div>
                <AdminBadge
                  tone={
                    rev.moderationStatus === 'approved'
                      ? 'success'
                      : rev.moderationStatus === 'rejected'
                        ? 'error'
                        : 'warning'
                  }
                >
                  {rev.moderationStatus}
                </AdminBadge>
              </div>
              <div className="mt-4 flex gap-2">
                <Button
                  variant="primary"
                  className="min-h-[36px] px-4 text-xs"
                  onClick={() => modMutation.mutate({ id: rev.id, status: 'approved' })}
                >
                  Approve
                </Button>
                <Button
                  variant="secondary"
                  className="min-h-[36px] px-4 text-xs"
                  onClick={() => modMutation.mutate({ id: rev.id, status: 'rejected' })}
                >
                  Reject
                </Button>
              </div>
            </div>
          ))}
        </div>
      </AdminStateBox>
    </div>
  );
}
