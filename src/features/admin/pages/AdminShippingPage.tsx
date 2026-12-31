import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@/components/Button';
import { formatMoney } from '@/lib/adminRules';
import { shippingRuleSchema } from '@/lib/adminValidators';
import {
  createShippingZoneAndRule,
  listShippingData,
  listShippingPincodeRules,
  saveShippingPincodeRule,
  toggleShippingRuleActive,
  updateShippingZoneStates,
} from '@/services/adminService';
import { useAdminAuth } from '../adminAuthContextValue';
import { AdminPageHeader, AdminStateBox } from '../components/AdminUi';

type RuleValues = z.output<typeof shippingRuleSchema>;

export function AdminShippingPage() {
  const { user } = useAdminAuth();
  const queryClient = useQueryClient();
  const [pincodeForm, setPincodeForm] = useState({
    pincodePrefix: '',
    state: '',
    zoneId: '',
    isServiceable: true,
    codAllowed: false,
    estimatedDaysMin: '',
    estimatedDaysMax: '',
    shippingOverrideInr: '',
    notes: '',
  });
  const [zoneStatesDraft, setZoneStatesDraft] = useState<Record<string, string>>({});
  const pincodeQuery = useQuery({
    queryKey: ['admin', 'shipping-pincodes'],
    queryFn: listShippingPincodeRules,
  });
  const pincodeMutation = useMutation({
    mutationFn: () =>
      saveShippingPincodeRule(
        {
          pincodePrefix: pincodeForm.pincodePrefix,
          zoneId: pincodeForm.zoneId || null,
          state: pincodeForm.state,
          isServiceable: pincodeForm.isServiceable,
          codAllowed: pincodeForm.codAllowed,
          estimatedDaysMin: pincodeForm.estimatedDaysMin
            ? Number(pincodeForm.estimatedDaysMin)
            : null,
          estimatedDaysMax: pincodeForm.estimatedDaysMax
            ? Number(pincodeForm.estimatedDaysMax)
            : null,
          shippingOverrideInr: pincodeForm.shippingOverrideInr
            ? Number(pincodeForm.shippingOverrideInr)
            : null,
          notes: pincodeForm.notes,
        },
        user?.email ?? 'admin',
      ),
    onSuccess: () => {
      setPincodeForm({
        pincodePrefix: '',
        state: '',
        zoneId: '',
        isServiceable: true,
        codAllowed: false,
        estimatedDaysMin: '',
        estimatedDaysMax: '',
        shippingOverrideInr: '',
        notes: '',
      });
      queryClient.invalidateQueries({ queryKey: ['admin', 'shipping-pincodes'] });
    },
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const shipQuery = useQuery({ queryKey: ['admin', 'shipping'], queryFn: listShippingData });
  const { register, handleSubmit, reset } = useForm({
    resolver: zodResolver(shippingRuleSchema),
    defaultValues: { flatRate: 0, handlingNote: 'Provider undecided; manual configuration only.' },
  });

  const createMutation = useMutation({
    mutationFn: (v: RuleValues) =>
      createShippingZoneAndRule(
        {
          zoneName: v.zoneName,
          ruleName: v.ruleName,
          flatRate: v.flatRate,
          freeShippingThreshold:
            typeof v.freeShippingThreshold === 'number' ? v.freeShippingThreshold : undefined,
          handlingNote: v.handlingNote,
        },
        user?.email ?? 'admin',
      ),
    onSuccess: () => {
      setErrorMsg(null);
      reset();
      queryClient.invalidateQueries({ queryKey: ['admin', 'shipping'] });
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Save failed'),
  });

  return (
    <div className="space-y-8">
      <AdminPageHeader
        title="Shipping Zones, Rules & Manual Shipments"
        description="Provider-neutral shipping rules and manual tracking records. No live courier API is connected in Phase 1."
      />

      {errorMsg && (
        <div role="alert" className="rounded-btn bg-[#FBEBEC] p-3 text-xs text-status-error">
          {errorMsg}
        </div>
      )}

      <form
        onSubmit={handleSubmit((v) => createMutation.mutate(v))}
        className="rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft"
      >
        <h2 className="font-display text-2xl text-ink-primary">Add Shipping Zone &amp; Rule</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-4">
          <input
            placeholder="Zone Name (e.g. All India)"
            {...register('zoneName')}
            className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
          />
          <input
            placeholder="Rule Name (e.g. Standard)"
            {...register('ruleName')}
            className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
          />
          <input
            type="number"
            step="0.01"
            placeholder="Flat Rate (INR)"
            {...register('flatRate')}
            className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
          />
          <Button type="submit" isLoading={createMutation.isPending}>
            Save Rule
          </Button>
        </div>
      </form>

      <div className="rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft">
        <h2 className="font-display text-2xl text-ink-primary">
          PIN Code Serviceability &amp; Overrides
        </h2>
        <p className="mt-1 text-xs text-ink-secondary">
          Configure 3–6 digit PIN prefixes for delivery blocking, COD eligibility, delivery ETA, or
          rate overrides.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <input
            placeholder="PIN / Prefix (e.g. 400001)"
            value={pincodeForm.pincodePrefix}
            onChange={(e) => setPincodeForm({ ...pincodeForm, pincodePrefix: e.target.value })}
            className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
          />
          <input
            placeholder="State (optional)"
            value={pincodeForm.state}
            onChange={(e) => setPincodeForm({ ...pincodeForm, state: e.target.value })}
            className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
          />
          <input
            type="number"
            placeholder="Rate Override ₹ (opt)"
            value={pincodeForm.shippingOverrideInr}
            onChange={(e) =>
              setPincodeForm({ ...pincodeForm, shippingOverrideInr: e.target.value })
            }
            className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
          />
          <input
            placeholder="Service note / message"
            value={pincodeForm.notes}
            onChange={(e) => setPincodeForm({ ...pincodeForm, notes: e.target.value })}
            className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
          />
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={pincodeForm.isServiceable}
              onChange={(e) => setPincodeForm({ ...pincodeForm, isServiceable: e.target.checked })}
            />
            Serviceable
          </label>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={pincodeForm.codAllowed}
              onChange={(e) => setPincodeForm({ ...pincodeForm, codAllowed: e.target.checked })}
            />
            Allow COD
          </label>
          <input
            type="number"
            placeholder="ETA Min Days"
            value={pincodeForm.estimatedDaysMin}
            onChange={(e) => setPincodeForm({ ...pincodeForm, estimatedDaysMin: e.target.value })}
            className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
          />
          <Button
            type="button"
            isLoading={pincodeMutation.isPending}
            onClick={() => pincodeMutation.mutate()}
          >
            Save PIN Rule
          </Button>
        </div>
        {(pincodeQuery.data ?? []).length > 0 && (
          <ul className="mt-4 divide-y divide-line-subtle text-xs">
            {pincodeQuery.data!.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  <code>{p.pincodePrefix}</code> {p.state ? `(${p.state})` : ''} ·{' '}
                  {p.isServiceable ? 'Serviceable' : 'Blocked'} ·{' '}
                  {p.codAllowed ? 'COD Yes' : 'COD No'}
                  {p.shippingOverrideInr !== null ? ` · Override ₹${p.shippingOverrideInr}` : ''}
                </span>
                <span className="text-ink-secondary">{p.notes}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <AdminStateBox
        isLoading={shipQuery.isLoading}
        error={shipQuery.error instanceof Error ? shipQuery.error : null}
        isEmpty={!shipQuery.data}
        emptyTitle="Shipping data unavailable"
      >
        {shipQuery.data && (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft">
              <h2 className="font-display text-2xl">Configured Rules &amp; Zones</h2>
              {shipQuery.data.rules.length === 0 ? (
                <p className="mt-3 text-sm text-ink-secondary">No shipping rules configured yet.</p>
              ) : (
                <ul className="mt-3 divide-y divide-line-subtle text-sm">
                  {shipQuery.data.rules.map((r) => (
                    <li
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                    >
                      <span>
                        {r.zoneName} · <strong>{r.name}</strong>
                        {r.freeShippingThreshold !== null
                          ? ` (Free ≥ ${formatMoney(r.freeShippingThreshold, r.currency)})`
                          : ''}
                      </span>
                      <div className="flex items-center gap-2">
                        <span>{formatMoney(r.flatRate, r.currency)}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await toggleShippingRuleActive(
                              r.id,
                              !r.isActive,
                              user?.email ?? 'admin',
                            );
                            queryClient.invalidateQueries({ queryKey: ['admin', 'shipping'] });
                          }}
                          className="rounded-pill border border-line-strong px-2 py-0.5 text-[11px] hover:bg-surface-sand"
                        >
                          {r.isActive ? 'Active' : 'Disabled'}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {shipQuery.data.zones.length > 0 && (
                <div className="mt-5 border-t border-line-subtle pt-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                    Zone State Mapping (comma-separated)
                  </h3>
                  <div className="mt-2 space-y-2">
                    {shipQuery.data.zones.map((z) => (
                      <div key={z.id} className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="min-w-[110px] font-semibold">{z.name}</span>
                        <input
                          placeholder="e.g. Maharashtra, Karnataka"
                          value={zoneStatesDraft[z.id] ?? z.states.join(', ')}
                          onChange={(e) =>
                            setZoneStatesDraft((prev) => ({ ...prev, [z.id]: e.target.value }))
                          }
                          className="h-9 flex-1 rounded-btn border border-line-strong bg-surface-ivory px-2.5 text-xs"
                        />
                        <Button
                          variant="secondary"
                          className="min-h-[34px] px-3 text-xs"
                          onClick={async () => {
                            const raw = zoneStatesDraft[z.id] ?? z.states.join(', ');
                            await updateShippingZoneStates(
                              z.id,
                              raw.split(','),
                              user?.email ?? 'admin',
                            );
                            queryClient.invalidateQueries({ queryKey: ['admin', 'shipping'] });
                          }}
                        >
                          Save States
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft">
              <h2 className="font-display text-2xl">Manual Shipments</h2>
              {shipQuery.data.shipments.length === 0 ? (
                <p className="mt-3 text-sm text-ink-secondary">No manual shipments recorded.</p>
              ) : (
                <ul className="mt-3 divide-y divide-line-subtle text-sm">
                  {shipQuery.data.shipments.map((s) => (
                    <li key={s.id} className="flex justify-between py-2.5">
                      <span>
                        {s.orderNumber} ({s.carrierName || 'Carrier pending'})
                      </span>
                      <span className="font-mono text-xs">{s.trackingNumber || s.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </AdminStateBox>
    </div>
  );
}
