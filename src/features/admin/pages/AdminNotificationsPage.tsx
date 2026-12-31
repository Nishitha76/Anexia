import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/Button';
import { listAdminNotifications, markNotificationRead } from '@/services/adminService';
import { AdminBadge, AdminPageHeader, AdminStateBox } from '../components/AdminUi';

export function AdminNotificationsPage() {
  const queryClient = useQueryClient();
  const notifQuery = useQuery({
    queryKey: ['admin', 'notifications'],
    queryFn: listAdminNotifications,
  });

  const readMutation = useMutation({
    mutationFn: markNotificationRead,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'notifications'] }),
  });

  return (
    <div>
      <AdminPageHeader
        title="Notifications"
        description="In-app operational alerts (such as low-stock triggers) with per-admin read tracking."
      />

      <AdminStateBox
        isLoading={notifQuery.isLoading}
        error={notifQuery.error instanceof Error ? notifQuery.error : null}
        isEmpty={(notifQuery.data ?? []).length === 0}
        emptyTitle="No notifications"
        emptyDescription="Real system events will appear here automatically."
      >
        <div className="space-y-3">
          {(notifQuery.data ?? []).map((n) => (
            <div
              key={n.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line-subtle bg-surface-pearl p-4 shadow-soft"
            >
              <div>
                <div className="flex items-center gap-2">
                  <AdminBadge tone={n.severity === 'warning' ? 'warning' : 'burgundy'}>
                    {n.severity}
                  </AdminBadge>
                  <p className="font-semibold">{n.title}</p>
                </div>
                <p className="mt-1 text-sm text-ink-secondary">{n.message}</p>
              </div>
              {n.isRead ? (
                <span className="text-xs text-ink-secondary">Read</span>
              ) : (
                <Button
                  variant="secondary"
                  className="min-h-[36px] px-3 text-xs"
                  onClick={() => readMutation.mutate(n.id)}
                >
                  Mark Read
                </Button>
              )}
            </div>
          ))}
        </div>
      </AdminStateBox>
    </div>
  );
}
