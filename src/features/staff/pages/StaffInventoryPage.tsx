import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@/components/Button';
import { staffInventoryAdjustSchema } from '@/lib/staffValidators';
import { adjustStaffInventoryStock, listStaffInventoryOverview } from '@/services/staffService';
import { useStaffAuth } from '../staffAuthContextValue';
import {
  StaffAccessDenied,
  StaffBadge,
  StaffPageHeader,
  StaffStateBox,
} from '../components/StaffUi';

type AdjustFormValues = z.input<typeof staffInventoryAdjustSchema>;

export function StaffInventoryPage() {
  const { can } = useStaffAuth();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const canView = can('inventory.view');
  const canAdjust = can('inventory.adjust');

  const invQuery = useQuery({
    queryKey: ['staff', 'inventory'],
    queryFn: listStaffInventoryOverview,
    enabled: canView,
  });

  const form = useForm<AdjustFormValues>({
    resolver: zodResolver(staffInventoryAdjustSchema),
    defaultValues: {
      variantId: '',
      locationId: '',
      quantityDelta: 0,
      movementType: 'receipt',
      notes: '',
    },
  });

  const adjustMutation = useMutation({
    mutationFn: (values: AdjustFormValues) => {
      const parsed = staffInventoryAdjustSchema.parse(values);
      return adjustStaffInventoryStock(parsed);
    },
    onSuccess: () => {
      setActionError(null);
      setSuccessMsg('Stock balance updated and logged cleanly.');
      form.reset({
        variantId: '',
        locationId: invQuery.data?.locations[0]?.id ?? '',
        quantityDelta: 0,
        movementType: 'receipt',
        notes: '',
      });
      void queryClient.invalidateQueries({ queryKey: ['staff', 'inventory'] });
      void queryClient.invalidateQueries({ queryKey: ['staff', 'work-summary'] });
    },
    onError: (err) =>
      setActionError(err instanceof Error ? err.message : 'Stock adjustment failed'),
  });

  if (!canView) {
    return <StaffAccessDenied permissionLabel="inventory.view" />;
  }

  return (
    <div className="space-y-8">
      <StaffPageHeader
        title="Stock Operations"
        description={
          canAdjust
            ? 'Inspect Main Warehouse stock levels and record audited receipts, adjustments, or write-offs. Product pricing and catalogue publishing stay Admin-only.'
            : 'Read-only stock availability across active warehouse locations.'
        }
      />

      {actionError && (
        <div role="alert" className="rounded-btn bg-[#FBEBEC] p-3 text-xs text-status-error">
          {actionError}
        </div>
      )}

      {successMsg && (
        <div className="rounded-btn border border-status-success/30 bg-[#E9F4EE] p-3 text-xs text-status-success">
          {successMsg}
        </div>
      )}

      <StaffStateBox
        isLoading={invQuery.isLoading}
        error={invQuery.error instanceof Error ? invQuery.error : null}
        isEmpty={!invQuery.data}
        emptyTitle="Inventory data unavailable"
      >
        {invQuery.data && (
          <div className="space-y-8">
            {canAdjust && (
              <form
                onSubmit={form.handleSubmit((v) => adjustMutation.mutate(v))}
                className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft"
              >
                <h2 className="font-display text-2xl">Record Stock Movement</h2>
                <div className="mt-4 grid gap-4 md:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold">SKU / Variant *</label>
                    <select
                      {...form.register('variantId')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                    >
                      <option value="">Select variant...</option>
                      {invQuery.data.balances.map((b) => (
                        <option key={b.id} value={b.variantId}>
                          {b.sku} — {b.productName} ({b.variantLabel}) [On hand: {b.quantityOnHand}]
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold">Warehouse Location *</label>
                    <select
                      {...form.register('locationId')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                    >
                      <option value="">Select location...</option>
                      {invQuery.data.locations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.name} ({loc.code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold">Movement Type</label>
                    <select
                      {...form.register('movementType')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                    >
                      <option value="receipt">Receipt (+)</option>
                      <option value="return_restock">Return Restock (+)</option>
                      <option value="adjustment">Cycle Count Adjustment (+/-)</option>
                      <option value="damaged_writeoff">Damaged Write-Off (-)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold">Quantity Delta *</label>
                    <input
                      type="number"
                      {...form.register('quantityDelta')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                      placeholder="e.g. 25 or -2"
                    />
                    {form.formState.errors.quantityDelta && (
                      <p className="mt-1 text-xs text-status-error">
                        {form.formState.errors.quantityDelta.message}
                      </p>
                    )}
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold">Reason / Notes</label>
                    <input
                      type="text"
                      {...form.register('notes')}
                      className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                      placeholder="Batch verification / cycle count note"
                    />
                  </div>
                </div>
                <div className="mt-4">
                  <Button type="submit" disabled={adjustMutation.isPending}>
                    {adjustMutation.isPending ? 'Recording...' : 'Apply Audited Adjustment'}
                  </Button>
                </div>
              </form>
            )}

            <section className="space-y-3">
              <h2 className="font-display text-2xl">Current Stock Balances</h2>
              {invQuery.data.balances.length === 0 ? (
                <p className="text-sm text-ink-secondary">No stock rows recorded yet.</p>
              ) : (
                <div className="overflow-x-auto rounded-card border border-line-subtle bg-surface-pearl shadow-soft">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-line-subtle bg-surface-sand/40 text-ink-secondary">
                        <th className="px-4 py-3">SKU</th>
                        <th className="px-4 py-3">Product / Variant</th>
                        <th className="px-4 py-3">Warehouse</th>
                        <th className="px-4 py-3">On Hand</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invQuery.data.balances.map((row) => {
                        const isOut = row.quantityOnHand === 0;
                        const isLow =
                          !isOut &&
                          row.lowStockThreshold !== null &&
                          row.quantityOnHand <= row.lowStockThreshold;
                        return (
                          <tr key={row.id} className="border-b border-line-subtle/60">
                            <td className="px-4 py-3 font-mono font-semibold">{row.sku}</td>
                            <td className="px-4 py-3">
                              {row.productName} ·{' '}
                              <span className="text-ink-secondary">{row.variantLabel}</span>
                            </td>
                            <td className="px-4 py-3">{row.locationName}</td>
                            <td className="px-4 py-3 font-bold">{row.quantityOnHand}</td>
                            <td className="px-4 py-3">
                              <StaffBadge tone={isOut ? 'error' : isLow ? 'warning' : 'success'}>
                                {isOut ? 'Out of Stock' : isLow ? 'Low Stock' : 'In Stock'}
                              </StaffBadge>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="space-y-3">
              <h2 className="font-display text-2xl">Recent Stock Ledger</h2>
              <div className="space-y-2">
                {invQuery.data.movements.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-line-subtle bg-surface-pearl px-4 py-3 text-xs"
                  >
                    <div>
                      <span className="font-mono font-semibold">{m.sku}</span> ·{' '}
                      <span className="capitalize">{m.movementType.replace('_', ' ')}</span> (
                      {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}) ·{' '}
                      {m.balanceBefore} → {m.balanceAfter}
                      {m.notes ? ` — ${m.notes}` : ''}
                    </div>
                    <span className="text-ink-secondary">
                      {new Date(m.createdAt).toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </StaffStateBox>
    </div>
  );
}
