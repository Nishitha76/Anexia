import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/Button';
import { formatMoney } from '@/lib/adminRules';
import { initiateRazorpayRefund, listReturns, updateReturnStatus } from '@/services/adminService';
import type { ReturnStatus } from '@/types/admin';
import { useAdminAuth } from '../adminAuthContextValue';
import { AdminBadge, AdminPageHeader, AdminStateBox } from '../components/AdminUi';

export function AdminReturnsPage() {
  const { user, can } = useAdminAuth();
  const queryClient = useQueryClient();
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [refundMsg, setRefundMsg] = useState<string | null>(null);
  const [refundErr, setRefundErr] = useState<string | null>(null);

  const returnsQuery = useQuery({ queryKey: ['admin', 'returns'], queryFn: listReturns });

  const updateMutation = useMutation({
    mutationFn: (params: { returnId: string; status: ReturnStatus; adminDecisionNote: string }) =>
      updateReturnStatus(params, user?.email ?? 'admin'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'returns'] }),
  });

  const refundMutation = useMutation({
    mutationFn: (params: {
      orderId: string;
      returnRequestId: string;
      amountInr: number;
      reason: string;
    }) => initiateRazorpayRefund(params),
    onSuccess: (res) => {
      setRefundErr(null);
      setRefundMsg(
        `Razorpay refund ${res.refundId} (${res.status}) processed for ₹${res.amountInr}.`,
      );
      queryClient.invalidateQueries({ queryKey: ['admin', 'returns'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'payment-ledger'] });
    },
    onError: (err) => {
      setRefundMsg(null);
      setRefundErr(err instanceof Error ? err.message : 'Unable to process Razorpay refund.');
    },
  });

  return (
    <div>
      <AdminPageHeader
        title="Returns &amp; Refunds"
        description="Review customer return requests and initiate verified Razorpay refunds when eligible."
      />

      {refundMsg && (
        <div
          role="status"
          className="mb-4 rounded-btn border border-status-success/30 bg-[#EFF6F0] p-3 text-xs text-status-success"
        >
          {refundMsg}
        </div>
      )}
      {refundErr && (
        <div
          role="alert"
          className="mb-4 rounded-btn border border-status-error/30 bg-[#FBEBEC] p-3 text-xs text-status-error"
        >
          {refundErr}
        </div>
      )}

      <AdminStateBox
        isLoading={returnsQuery.isLoading}
        error={returnsQuery.error instanceof Error ? returnsQuery.error : null}
        isEmpty={(returnsQuery.data ?? []).length === 0}
        emptyTitle="No return requests recorded"
      >
        <div className="space-y-4">
          {(returnsQuery.data ?? []).map((ret) => (
            <div
              key={ret.id}
              className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">
                    {ret.orderNumber} · {ret.customerName}
                  </p>
                  <p className="mt-1 text-sm text-ink-secondary">{ret.reason}</p>
                  <p className="mt-1 text-xs text-ink-secondary">
                    Requested: <strong>{formatMoney(ret.requestedRefundAmount)}</strong> · External
                    gateway state: <code>{ret.externalRefundStatus}</code>
                    {ret.razorpayRefundId ? ` · Refund ID: ${ret.razorpayRefundId}` : ''}
                  </p>
                </div>
                <AdminBadge tone="warning">{ret.status}</AdminBadge>
              </div>
              <div className="mt-4 flex flex-wrap gap-3">
                <input
                  type="text"
                  aria-label={`Decision note for ${ret.orderNumber}`}
                  placeholder="Internal decision note..."
                  value={noteById[ret.id] ?? ret.adminDecisionNote}
                  onChange={(e) => setNoteById((p) => ({ ...p, [ret.id]: e.target.value }))}
                  className="h-10 min-w-[220px] flex-1 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                />
                <Button
                  variant="secondary"
                  className="min-h-[38px] px-4 text-xs"
                  onClick={() =>
                    updateMutation.mutate({
                      returnId: ret.id,
                      status: 'approved_internal',
                      adminDecisionNote: noteById[ret.id] ?? ret.adminDecisionNote,
                    })
                  }
                >
                  Approve Internally
                </Button>
                <Button
                  variant="secondary"
                  className="min-h-[38px] px-4 text-xs"
                  onClick={() =>
                    updateMutation.mutate({
                      returnId: ret.id,
                      status: 'rejected',
                      adminDecisionNote: noteById[ret.id] ?? ret.adminDecisionNote,
                    })
                  }
                >
                  Reject
                </Button>
                {(can('returns.manage') || can('orders.manage')) &&
                  ret.requestedRefundAmount > 0 &&
                  !ret.razorpayRefundId &&
                  ret.status !== 'rejected' && (
                    <Button
                      variant="primary"
                      className="min-h-[38px] px-4 text-xs"
                      isLoading={refundMutation.isPending}
                      onClick={() =>
                        refundMutation.mutate({
                          orderId: ret.orderId,
                          returnRequestId: ret.id,
                          amountInr: ret.requestedRefundAmount,
                          reason: noteById[ret.id] || ret.reason || 'Approved return refund',
                        })
                      }
                    >
                      Issue Razorpay Refund ({formatMoney(ret.requestedRefundAmount)})
                    </Button>
                  )}
              </div>
            </div>
          ))}
        </div>
      </AdminStateBox>
    </div>
  );
}
