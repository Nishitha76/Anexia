import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Check, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/Button';
import { env } from '@/lib/env';
import { formatMoney } from '@/lib/adminRules';
import {
  getPaymentGatewayAdminSettings,
  listPaymentTransactionsAndWebhooks,
  reconcileOrderPayment,
  savePaymentGatewayAdminSettings,
  testRazorpayApiConnection,
} from '@/services/adminService';
import type { PaymentGatewaySettingsRecord } from '@/types/admin';
import { useAdminAuth } from '../adminAuthContextValue';
import { AdminStateBox } from '../components/AdminUi';

const DEFAULT_SETTINGS: PaymentGatewaySettingsRecord = {
  provider: 'razorpay',
  gatewayEnabled: false,
  gatewayMode: 'test',
  liveModeApproved: false,
  razorpayTestKeyId: '',
  razorpayLiveKeyId: '',
  currency: 'INR',
  captureMode: 'automatic',
  codEnabled: false,
  codMinOrderInr: 0,
  codMaxOrderInr: null,
  codFeeInr: 0,
  reservationTtlMinutes: 20,
  webhookConfigured: false,
};

export function AdminPaymentsPage() {
  const { user, can } = useAdminAuth();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<PaymentGatewaySettingsRecord>(DEFAULT_SETTINGS);
  const [codMaxInput, setCodMaxInput] = useState('');
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const settingsQuery = useQuery({
    queryKey: ['admin', 'payment-gateway-settings'],
    queryFn: getPaymentGatewayAdminSettings,
  });

  const ledgerQuery = useQuery({
    queryKey: ['admin', 'payment-ledger'],
    queryFn: listPaymentTransactionsAndWebhooks,
  });

  useEffect(() => {
    if (settingsQuery.data) {
      setForm(settingsQuery.data);
      setCodMaxInput(
        settingsQuery.data.codMaxOrderInr !== null ? String(settingsQuery.data.codMaxOrderInr) : '',
      );
    }
  }, [settingsQuery.data]);

  const webhookUrl = env.VITE_SUPABASE_URL
    ? `${env.VITE_SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/razorpay-webhook`
    : 'Configure VITE_SUPABASE_URL to generate webhook endpoint URL';

  const saveMutation = useMutation({
    mutationFn: () =>
      savePaymentGatewayAdminSettings(
        {
          ...form,
          codMaxOrderInr: codMaxInput.trim() === '' ? null : Number(codMaxInput),
        },
        user?.email ?? '',
      ),
    onSuccess: () => {
      setErrorMessage(null);
      setStatusMessage('Payment gateway settings saved and audit-logged.');
      queryClient.invalidateQueries({ queryKey: ['admin', 'payment-gateway-settings'] });
      queryClient.invalidateQueries({ queryKey: ['public-payment-config'] });
    },
    onError: (err) => {
      setStatusMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save payment settings.');
    },
  });

  const reconcileMutation = useMutation({
    mutationFn: (orderId: string) => reconcileOrderPayment(orderId),
    onSuccess: (res) => {
      setErrorMessage(null);
      setStatusMessage(
        `Reconciled order payment: status=${res.reconciledStatus}${res.razorpayPaymentId ? ` (${res.razorpayPaymentId})` : ''}`,
      );
      queryClient.invalidateQueries({ queryKey: ['admin', 'payment-ledger'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'orders'] });
    },
    onError: (err) => {
      setStatusMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Payment reconciliation failed.');
    },
  });

  const testApiMutation = useMutation({
    mutationFn: testRazorpayApiConnection,
    onSuccess: (res) => {
      setErrorMessage(null);
      setStatusMessage(
        `Razorpay ${res.mode.toUpperCase()} API verified (${res.keyId}). Webhook secret set: ${res.webhookSecretConfigured ? 'Yes' : 'No'}.`,
      );
    },
    onError: (err) => {
      setStatusMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Razorpay API connection test failed.');
    },
  });

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      setErrorMessage('Clipboard copy failed; select and copy the webhook URL manually.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-line-subtle pb-4">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-burgundy-soft">
          Razorpay &amp; Settlement Controls
        </p>
        <h1 className="mt-1 font-display text-3xl text-ink-primary">Payments &amp; Gateways</h1>
        <p className="mt-1 text-xs text-ink-secondary">
          Configure non-secret Razorpay public Key IDs, Test/Live mode guardrails, Cash on Delivery
          rules, and inspect verified transactions and webhook events. Key secrets live strictly
          inside Supabase Edge Function secrets.
        </p>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="rounded-btn border border-status-success/30 bg-[#EFF6F0] p-3 text-xs text-status-success"
        >
          {statusMessage}
        </div>
      )}
      {errorMessage && (
        <div
          role="alert"
          className="rounded-btn border border-status-error/30 bg-[#FBEBEC] p-3 text-xs text-status-error"
        >
          {errorMessage}
        </div>
      )}

      {/* Secret boundary reminder */}
      <div className="rounded-card border border-line-subtle bg-[#FFF9F0] p-4 text-xs text-ink-primary">
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-brand-burgundy" aria-hidden="true" />
          <div>
            <p className="font-semibold text-brand-burgundy">
              Server-Side Secret Policy (Zero Browser Secret Exposure)
            </p>
            <p className="mt-1 text-ink-secondary">
              Razorpay Key Secret and Webhook Signing Secret are never entered or stored in the
              browser. Set them exclusively via Supabase Edge Function secrets before enabling
              online payments.
            </p>
          </div>
        </div>
      </div>

      <AdminStateBox
        isLoading={settingsQuery.isLoading}
        error={settingsQuery.error instanceof Error ? settingsQuery.error : null}
        isEmpty={false}
        emptyTitle=""
        emptyDescription=""
      >
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Gateway Mode & Public Keys */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
            className="space-y-4 rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft"
          >
            <h2 className="font-display text-xl">1. Razorpay Gateway Settings</h2>

            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={form.gatewayEnabled}
                onChange={(e) => setForm({ ...form, gatewayEnabled: e.target.checked })}
              />
              Enable Razorpay Online Checkout
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="pg-mode" className="block text-xs font-semibold">
                  Active Mode
                </label>
                <select
                  id="pg-mode"
                  value={form.gatewayMode}
                  onChange={(e) =>
                    setForm({ ...form, gatewayMode: e.target.value as 'test' | 'live' })
                  }
                  className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                >
                  <option value="test">Test Mode (Recommended)</option>
                  <option value="live">Live Mode (Requires Approval)</option>
                </select>
              </div>
              <div>
                <label htmlFor="pg-ttl" className="block text-xs font-semibold">
                  Stock Reservation TTL (min)
                </label>
                <input
                  id="pg-ttl"
                  type="number"
                  min={5}
                  max={120}
                  value={form.reservationTtlMinutes}
                  onChange={(e) =>
                    setForm({ ...form, reservationTtlMinutes: Number(e.target.value || 20) })
                  }
                  className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="pg-test-key" className="block text-xs font-semibold">
                Razorpay Test Key ID (public, starts with rzp_test_)
              </label>
              <input
                id="pg-test-key"
                placeholder="rzp_test_..."
                value={form.razorpayTestKeyId}
                onChange={(e) => setForm({ ...form, razorpayTestKeyId: e.target.value })}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 font-mono text-sm"
              />
            </div>

            <div>
              <label htmlFor="pg-live-key" className="block text-xs font-semibold">
                Razorpay Live Key ID (public, starts with rzp_live_)
              </label>
              <input
                id="pg-live-key"
                placeholder="rzp_live_..."
                value={form.razorpayLiveKeyId}
                onChange={(e) => setForm({ ...form, razorpayLiveKeyId: e.target.value })}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 font-mono text-sm"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={form.liveModeApproved}
                onChange={(e) => setForm({ ...form, liveModeApproved: e.target.checked })}
              />
              Explicit Owner Approval for Live Mode Cutover (required if Mode = Live)
            </label>

            <label className="flex items-center gap-2 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={form.webhookConfigured}
                onChange={(e) => setForm({ ...form, webhookConfigured: e.target.checked })}
              />
              Razorpay Webhook Verified &amp; Active in Dashboard
            </label>

            <div className="border-t border-line-subtle pt-4">
              <h3 className="font-display text-lg">2. Cash on Delivery (COD)</h3>
              <label className="mt-2 flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={form.codEnabled}
                  onChange={(e) => setForm({ ...form, codEnabled: e.target.checked })}
                />
                Enable Cash on Delivery
              </label>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="cod-min" className="block text-xs font-semibold">
                    Min Order (₹)
                  </label>
                  <input
                    id="cod-min"
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.codMinOrderInr}
                    onChange={(e) =>
                      setForm({ ...form, codMinOrderInr: Number(e.target.value || 0) })
                    }
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="cod-max" className="block text-xs font-semibold">
                    Max Order (₹, opt)
                  </label>
                  <input
                    id="cod-max"
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="No limit"
                    value={codMaxInput}
                    onChange={(e) => setCodMaxInput(e.target.value)}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="cod-fee" className="block text-xs font-semibold">
                    COD Fee (₹)
                  </label>
                  <input
                    id="cod-fee"
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.codFeeInr}
                    onChange={(e) => setForm({ ...form, codFeeInr: Number(e.target.value || 0) })}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                </div>
              </div>
            </div>

            {can('settings.manage') && (
              <div className="flex flex-wrap gap-3">
                <Button type="submit" isLoading={saveMutation.isPending}>
                  Save Payment Gateway Settings
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  isLoading={testApiMutation.isPending}
                  onClick={() => testApiMutation.mutate()}
                >
                  Test Razorpay API Credentials
                </Button>
              </div>
            )}
          </form>

          {/* Webhook Endpoint & Status */}
          <div className="space-y-4 rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft">
            <h2 className="font-display text-xl">Razorpay Webhook Endpoint</h2>
            <p className="text-xs text-ink-secondary">
              Register this endpoint in Razorpay Dashboard for events <code>payment.captured</code>,{' '}
              <code>order.paid</code>, <code>payment.failed</code>, <code>refund.processed</code>,
              and <code>refund.failed</code>.
            </p>
            <div className="flex items-center gap-2 rounded-btn border border-line-subtle bg-surface-ivory p-2.5 text-xs">
              <code className="flex-1 break-all">{webhookUrl}</code>
              <button
                type="button"
                onClick={handleCopyWebhook}
                className="inline-flex h-8 items-center gap-1 rounded-btn border border-line-strong px-2.5 text-xs font-semibold hover:bg-surface-sand"
              >
                {copiedWebhook ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedWebhook ? 'Copied' : 'Copy'}
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-3 border-t border-line-subtle pt-4 text-xs">
              <div>
                <dt className="text-ink-secondary">Currency</dt>
                <dd className="font-semibold">{form.currency}</dd>
              </div>
              <div>
                <dt className="text-ink-secondary">Capture Mode</dt>
                <dd className="font-semibold">{form.captureMode}</dd>
              </div>
              <div>
                <dt className="text-ink-secondary">Transactions Recorded</dt>
                <dd className="font-semibold">{ledgerQuery.data?.transactions.length ?? 0}</dd>
              </div>
              <div>
                <dt className="text-ink-secondary">Webhook Events Logged</dt>
                <dd className="font-semibold">{ledgerQuery.data?.webhooks.length ?? 0}</dd>
              </div>
            </dl>
          </div>
        </div>
      </AdminStateBox>

      {/* Transactions Ledger */}
      <AdminStateBox
        isLoading={ledgerQuery.isLoading}
        error={ledgerQuery.error instanceof Error ? ledgerQuery.error : null}
        isEmpty={(ledgerQuery.data?.transactions.length ?? 0) === 0}
        emptyTitle="No payment transactions yet"
        emptyDescription="Online Razorpay and COD payment attempts will appear here once customers begin checking out."
      >
        <div className="rounded-card border border-line-subtle bg-surface-pearl shadow-soft">
          <div className="border-b border-line-subtle px-5 py-3">
            <h2 className="font-display text-lg">Payment Transactions</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line-subtle bg-surface-ivory text-[11px] uppercase tracking-wider text-ink-secondary">
                <tr>
                  <th className="px-4 py-3">Order #</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Razorpay IDs</th>
                  <th className="px-4 py-3">Sig</th>
                  <th className="px-4 py-3 text-right">Reconcile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle">
                {(ledgerQuery.data?.transactions ?? []).map((tx) => (
                  <tr key={tx.id}>
                    <td className="px-4 py-3 font-semibold">{tx.orderNumber}</td>
                    <td className="px-4 py-3 uppercase">{tx.mode}</td>
                    <td className="px-4 py-3">{tx.status}</td>
                    <td className="px-4 py-3">{formatMoney(tx.amountInr)}</td>
                    <td className="px-4 py-3 font-mono text-[11px]">
                      <div>{tx.razorpayOrderId ?? '—'}</div>
                      <div className="text-ink-secondary">{tx.razorpayPaymentId ?? '—'}</div>
                    </td>
                    <td className="px-4 py-3">
                      {tx.razorpaySignatureVerified ? 'Verified' : 'Pending'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {tx.provider === 'razorpay' &&
                        tx.razorpayOrderId &&
                        tx.status !== 'captured' &&
                        can('orders.manage') && (
                          <Button
                            variant="secondary"
                            className="min-h-[30px] px-2.5 text-[11px]"
                            isLoading={reconcileMutation.isPending}
                            onClick={() => reconcileMutation.mutate(tx.orderId)}
                          >
                            Reconcile
                          </Button>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </AdminStateBox>

      {/* Webhook Events */}
      {(ledgerQuery.data?.webhooks.length ?? 0) > 0 && (
        <div className="rounded-card border border-line-subtle bg-surface-pearl shadow-soft">
          <div className="border-b border-line-subtle px-5 py-3">
            <h2 className="font-display text-lg">Verified Webhook Event Log</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line-subtle bg-surface-ivory text-[11px] uppercase tracking-wider text-ink-secondary">
                <tr>
                  <th className="px-4 py-3">Event Type</th>
                  <th className="px-4 py-3">Event ID</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Note</th>
                  <th className="px-4 py-3">Received</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle">
                {ledgerQuery.data!.webhooks.map((wh) => (
                  <tr key={wh.id}>
                    <td className="px-4 py-2.5 font-semibold">{wh.eventType}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">{wh.eventId}</td>
                    <td className="px-4 py-2.5">{wh.processingStatus}</td>
                    <td className="px-4 py-2.5 text-ink-secondary">{wh.processingNote}</td>
                    <td className="px-4 py-2.5 text-ink-secondary">
                      {new Date(wh.receivedAt).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
