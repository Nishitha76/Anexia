import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/Button';
import { listSupportEnquiries, updateSupportEnquiry } from '@/services/adminService';
import type { SupportEnquiryRecord } from '@/types/admin';
import { useAdminAuth } from '../adminAuthContextValue';
import { AdminBadge, AdminPageHeader, AdminStateBox } from '../components/AdminUi';

export function AdminSupportPage() {
  const { user } = useAdminAuth();
  const queryClient = useQueryClient();
  const [notes, setNotes] = useState<Record<string, string>>({});

  const supportQuery = useQuery({
    queryKey: ['admin', 'support'],
    queryFn: listSupportEnquiries,
  });

  const updateMutation = useMutation({
    mutationFn: (params: {
      enquiryId: string;
      status: SupportEnquiryRecord['status'];
      internalNote: string;
    }) => updateSupportEnquiry(params, user?.email ?? 'admin'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'support'] }),
  });

  return (
    <div>
      <AdminPageHeader
        title="Customer Support"
        description="Manage customer support enquiries and internal handling notes."
      />

      <AdminStateBox
        isLoading={supportQuery.isLoading}
        error={supportQuery.error instanceof Error ? supportQuery.error : null}
        isEmpty={(supportQuery.data ?? []).length === 0}
        emptyTitle="No support enquiries recorded"
      >
        <div className="space-y-4">
          {(supportQuery.data ?? []).map((enq) => (
            <div
              key={enq.id}
              className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{enq.subject}</p>
                  <p className="text-xs text-ink-secondary">
                    {enq.customerName} ({enq.customerEmail})
                  </p>
                  <p className="mt-2 text-sm">{enq.message}</p>
                </div>
                <AdminBadge tone={enq.status === 'resolved' ? 'success' : 'warning'}>
                  {enq.status}
                </AdminBadge>
              </div>
              <div className="mt-4 flex flex-wrap gap-3">
                <input
                  type="text"
                  aria-label={`Internal note for ${enq.subject}`}
                  placeholder="Internal note..."
                  value={notes[enq.id] ?? enq.internalNote}
                  onChange={(e) => setNotes((p) => ({ ...p, [enq.id]: e.target.value }))}
                  className="h-10 min-w-[220px] flex-1 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                />
                <Button
                  variant="secondary"
                  className="min-h-[36px] px-4 text-xs"
                  onClick={() =>
                    updateMutation.mutate({
                      enquiryId: enq.id,
                      status: 'in_progress',
                      internalNote: notes[enq.id] ?? enq.internalNote,
                    })
                  }
                >
                  In Progress
                </Button>
                <Button
                  variant="primary"
                  className="min-h-[36px] px-4 text-xs"
                  onClick={() =>
                    updateMutation.mutate({
                      enquiryId: enq.id,
                      status: 'resolved',
                      internalNote: notes[enq.id] ?? enq.internalNote,
                    })
                  }
                >
                  Resolve
                </Button>
              </div>
            </div>
          ))}
        </div>
      </AdminStateBox>
    </div>
  );
}
