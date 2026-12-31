import { useQuery } from '@tanstack/react-query';
import { listOwnStaffAuditLogs } from '@/services/staffService';
import { useStaffAuth } from '../staffAuthContextValue';
import {
  StaffAccessDenied,
  StaffBadge,
  StaffPageHeader,
  StaffStateBox,
} from '../components/StaffUi';

export function StaffActivityPage() {
  const { session, canAny } = useStaffAuth();
  const allowed = canAny(['audit.view_own', 'audit.view']);

  const activityQuery = useQuery({
    queryKey: ['staff', 'own-audit', session?.userId],
    queryFn: () => listOwnStaffAuditLogs(session?.userId ?? ''),
    enabled: allowed && Boolean(session?.userId),
  });

  if (!allowed) {
    return <StaffAccessDenied permissionLabel="audit.view_own" />;
  }

  return (
    <div className="space-y-6">
      <StaffPageHeader
        title="My Recorded Activity"
        description="Immutable log of actions recorded under your authenticated staff account only."
      />

      <StaffStateBox
        isLoading={activityQuery.isLoading}
        error={activityQuery.error instanceof Error ? activityQuery.error : null}
        isEmpty={(activityQuery.data ?? []).length === 0}
        emptyTitle="No recorded actions yet"
      >
        <div className="space-y-2">
          {(activityQuery.data ?? []).map((entry) => (
            <div
              key={entry.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-line-subtle bg-surface-pearl px-4 py-3 text-xs shadow-soft"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <StaffBadge tone="brand">{entry.action}</StaffBadge>
                  <span className="font-medium text-ink-primary">{entry.summary}</span>
                </div>
                <p className="mt-1 text-[11px] text-ink-secondary">
                  Target: {entry.entityType} ({entry.entityId})
                </p>
              </div>
              <span className="text-ink-secondary">
                {new Date(entry.createdAt).toLocaleString('en-IN')}
              </span>
            </div>
          ))}
        </div>
      </StaffStateBox>
    </div>
  );
}
