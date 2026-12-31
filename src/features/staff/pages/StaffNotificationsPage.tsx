import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/Button';
import { listStaffNotifications, markStaffNotificationRead } from '@/services/staffService';
import { StaffBadge, StaffPageHeader, StaffStateBox } from '../components/StaffUi';

export function StaffNotificationsPage() {
  const queryClient = useQueryClient();
  const notifQuery = useQuery({
    queryKey: ['staff', 'notifications'],
    queryFn: listStaffNotifications,
  });

  const readMutation = useMutation({
    mutationFn: (id: string) => markStaffNotificationRead(id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['staff', 'notifications'] }),
  });

  return (
    <div className="space-y-6">
      <StaffPageHeader
        title="Staff Alerts & Notifications"
        description="Operational alerts and assignment notices scoped to your account and permissions."
      />

      <StaffStateBox
        isLoading={notifQuery.isLoading}
        error={notifQuery.error instanceof Error ? notifQuery.error : null}
        isEmpty={(notifQuery.data ?? []).length === 0}
        emptyTitle="No notifications for your account"
      >
        <div className="space-y-3">
          {(notifQuery.data ?? []).map((n) => (
            <div
              key={n.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line-subtle bg-surface-pearl p-4 shadow-soft"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold text-ink-primary">{n.title}</p>
                  <StaffBadge
                    tone={
                      n.severity === 'critical'
                        ? 'error'
                        : n.severity === 'warning'
                          ? 'warning'
                          : 'neutral'
                    }
                  >
                    {n.severity}
                  </StaffBadge>
                  {!n.isRead && <StaffBadge tone="brand">Unread</StaffBadge>}
                </div>
                <p className="mt-1 text-xs text-ink-secondary">{n.message}</p>
                <p className="mt-1 text-[11px] text-ink-secondary">
                  {new Date(n.createdAt).toLocaleString('en-IN')}
                </p>
              </div>
              {!n.isRead && (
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
      </StaffStateBox>
    </div>
  );
}
