import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/Button';
import {
  assignStaffSupportEnquiry,
  listStaffAssignees,
  listStaffSupportEnquiries,
  updateStaffSupportEnquiry,
} from '@/services/staffService';
import type { StaffSupportEnquiry } from '@/types/staff';
import { useStaffAuth } from '../staffAuthContextValue';
import {
  StaffAccessDenied,
  StaffBadge,
  StaffPageHeader,
  StaffStateBox,
} from '../components/StaffUi';

export function StaffSupportPage() {
  const { session, can, canAny } = useStaffAuth();
  const queryClient = useQueryClient();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [actionError, setActionError] = useState<string | null>(null);

  const allowed = canAny(['support.view_assigned', 'support.manage']);
  const canAssign = can('support.assign') || can('support.manage');

  const enquiriesQuery = useQuery({
    queryKey: ['staff', 'support'],
    queryFn: listStaffSupportEnquiries,
    enabled: allowed,
  });

  const assigneesQuery = useQuery({
    queryKey: ['staff', 'assignees'],
    queryFn: listStaffAssignees,
    enabled: allowed && canAssign,
  });

  const updateMutation = useMutation({
    mutationFn: (params: {
      enquiryId: string;
      status: StaffSupportEnquiry['status'];
      internalNote: string;
      claimIfUnassigned?: boolean;
    }) => updateStaffSupportEnquiry(params),
    onSuccess: () => {
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ['staff', 'support'] });
      void queryClient.invalidateQueries({ queryKey: ['staff', 'work-summary'] });
    },
    onError: (err) => setActionError(err instanceof Error ? err.message : 'Enquiry update failed'),
  });

  const assignMutation = useMutation({
    mutationFn: (params: { enquiryId: string; staffUserId: string | null }) =>
      assignStaffSupportEnquiry(params.enquiryId, params.staffUserId),
    onSuccess: () => {
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ['staff', 'support'] });
    },
    onError: (err) => setActionError(err instanceof Error ? err.message : 'Assignment failed'),
  });

  if (!allowed) {
    return <StaffAccessDenied permissionLabel="support.view_assigned" />;
  }

  return (
    <div className="space-y-6">
      <StaffPageHeader
        title="Support Desk"
        description="Respond to assigned and open customer enquiries. Customer contact details are revealed only on assigned enquiries; linked orders show non-financial tracking status only."
      />

      {actionError && (
        <div role="alert" className="rounded-btn bg-[#FBEBEC] p-3 text-xs text-status-error">
          {actionError}
        </div>
      )}

      <StaffStateBox
        isLoading={enquiriesQuery.isLoading}
        error={enquiriesQuery.error instanceof Error ? enquiriesQuery.error : null}
        isEmpty={(enquiriesQuery.data ?? []).length === 0}
        emptyTitle="No support enquiries assigned or open"
      >
        <div className="space-y-4">
          {(enquiriesQuery.data ?? []).map((enq) => {
            const isAssignedToSelf = enq.assignedTo === session?.userId;
            const isUnassigned = !enq.assignedTo;

            return (
              <div
                key={enq.id}
                className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-ink-primary">{enq.subject}</p>
                      <StaffBadge tone={enq.status === 'resolved' ? 'success' : 'warning'}>
                        {enq.status}
                      </StaffBadge>
                      {enq.assignedStaffName && (
                        <StaffBadge tone="brand">Assigned: {enq.assignedStaffName}</StaffBadge>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-ink-secondary">
                      Contact: {enq.customerName} ({enq.customerEmail})
                      {enq.customerPhone ? ` · ${enq.customerPhone}` : ''}
                    </p>
                    {enq.orderNumber && (
                      <p className="mt-1 text-xs font-medium text-brand-burgundy-soft">
                        Linked Order: {enq.orderNumber} · {enq.orderStatus} ({enq.fulfilmentStatus})
                        {enq.trackingNumber ? ` · AWB ${enq.trackingNumber}` : ''}
                      </p>
                    )}
                    <p className="mt-2 text-sm text-ink-primary">{enq.message}</p>
                  </div>

                  {canAssign && (
                    <select
                      aria-label={`Assign enquiry ${enq.subject}`}
                      value={enq.assignedTo ?? ''}
                      disabled={assignMutation.isPending}
                      onChange={(e) =>
                        assignMutation.mutate({
                          enquiryId: enq.id,
                          staffUserId: e.target.value || null,
                        })
                      }
                      className="h-9 rounded-btn border border-line-strong bg-surface-ivory px-2.5 text-xs"
                    >
                      <option value="">Unassigned</option>
                      {(assigneesQuery.data ?? []).map((a) => (
                        <option key={a.userId} value={a.userId}>
                          {a.displayName}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {(isAssignedToSelf || isUnassigned || can('support.manage')) && (
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line-subtle pt-3">
                    <input
                      type="text"
                      aria-label={`Internal handling note for ${enq.subject}`}
                      placeholder="Internal resolution note..."
                      value={notes[enq.id] ?? enq.internalNote}
                      onChange={(e) => setNotes((p) => ({ ...p, [enq.id]: e.target.value }))}
                      className="h-9 min-w-[220px] flex-1 rounded-btn border border-line-strong bg-surface-ivory px-3 text-xs"
                    />
                    <Button
                      variant="secondary"
                      className="min-h-[36px] px-3 text-xs"
                      disabled={updateMutation.isPending}
                      onClick={() =>
                        updateMutation.mutate({
                          enquiryId: enq.id,
                          status: 'in_progress',
                          internalNote: notes[enq.id] ?? enq.internalNote,
                          claimIfUnassigned: isUnassigned,
                        })
                      }
                    >
                      {isUnassigned ? 'Claim & Start' : 'In Progress'}
                    </Button>
                    <Button
                      className="min-h-[36px] px-3 text-xs"
                      disabled={updateMutation.isPending}
                      onClick={() =>
                        updateMutation.mutate({
                          enquiryId: enq.id,
                          status: 'resolved',
                          internalNote: notes[enq.id] ?? enq.internalNote,
                          claimIfUnassigned: isUnassigned,
                        })
                      }
                    >
                      Mark Resolved
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </StaffStateBox>
    </div>
  );
}
