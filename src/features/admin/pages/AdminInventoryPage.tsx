import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@/components/Button';
import { inventoryAdjustmentSchema } from '@/lib/adminValidators';
import {
  adjustInventoryStock,
  listInventoryLocations,
  listInventoryMovements,
  listInventoryStock,
  listProducts,
  listSuppliers,
} from '@/services/adminService';
import { AdminBadge, AdminPageHeader, AdminStateBox } from '../components/AdminUi';

type AdjustmentValues = z.output<typeof inventoryAdjustmentSchema>;

export function AdminInventoryPage() {
  const queryClient = useQueryClient();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const productsQuery = useQuery({ queryKey: ['admin', 'products'], queryFn: listProducts });
  const locationsQuery = useQuery({
    queryKey: ['admin', 'locations'],
    queryFn: listInventoryLocations,
  });
  const stockQuery = useQuery({ queryKey: ['admin', 'stock'], queryFn: listInventoryStock });
  const movementsQuery = useQuery({
    queryKey: ['admin', 'movements'],
    queryFn: listInventoryMovements,
  });
  const suppliersQuery = useQuery({ queryKey: ['admin', 'suppliers'], queryFn: listSuppliers });

  const allVariants = (productsQuery.data ?? []).flatMap((p) =>
    p.variants.map((v) => ({ ...v, productName: p.name })),
  );

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(inventoryAdjustmentSchema),
    defaultValues: { movementType: 'receipt', quantityDelta: 10, notes: '' },
  });

  const adjustMutation = useMutation({
    mutationFn: (v: AdjustmentValues) =>
      adjustInventoryStock({
        variantId: v.variantId,
        locationId: v.locationId,
        quantityDelta: v.quantityDelta,
        movementType: v.movementType,
        supplierId: v.supplierId || undefined,
        unitCost: typeof v.unitCost === 'number' ? v.unitCost : undefined,
        notes: v.notes,
      }),
    onSuccess: () => {
      setErrorMsg(null);
      reset({ movementType: 'receipt', quantityDelta: 10, notes: '' });
      queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Stock adjustment failed'),
  });

  return (
    <div className="space-y-8">
      <AdminPageHeader
        title="Inventory Stock & Movement Ledger"
        description="Atomic, concurrency-safe stock balances backed by adjust_inventory_stock RPC. Negative stock is disallowed."
      />

      {errorMsg && (
        <div role="alert" className="rounded-btn bg-[#FBEBEC] p-3 text-xs text-status-error">
          {errorMsg}
        </div>
      )}

      <form
        onSubmit={handleSubmit((v) => adjustMutation.mutate(v))}
        className="rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft"
      >
        <h2 className="font-display text-2xl text-ink-primary">Record Inventory Movement</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="inv-var" className="block text-xs font-semibold">
              Variant SKU
            </label>
            <select
              id="inv-var"
              {...register('variantId')}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            >
              <option value="">Select variant</option>
              {allVariants.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.sku} — {v.productName} ({v.label})
                </option>
              ))}
            </select>
            {errors.variantId && (
              <p className="mt-1 text-xs text-status-error">{errors.variantId.message}</p>
            )}
          </div>
          <div>
            <label htmlFor="inv-loc" className="block text-xs font-semibold">
              Warehouse Location
            </label>
            <select
              id="inv-loc"
              {...register('locationId')}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            >
              <option value="">Select location</option>
              {(locationsQuery.data ?? []).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="inv-type" className="block text-xs font-semibold">
              Movement Type
            </label>
            <select
              id="inv-type"
              {...register('movementType')}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            >
              <option value="opening">Opening Stock</option>
              <option value="receipt">Supplier Receipt</option>
              <option value="adjustment">Manual Adjustment</option>
              <option value="return_restock">Return Restock</option>
              <option value="damaged_writeoff">Damaged / Write-off</option>
            </select>
          </div>
          <div>
            <label htmlFor="inv-delta" className="block text-xs font-semibold">
              Quantity Delta (+/-)
            </label>
            <input
              id="inv-delta"
              type="number"
              {...register('quantityDelta')}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="inv-sup" className="block text-xs font-semibold">
              Supplier (optional)
            </label>
            <select
              id="inv-sup"
              {...register('supplierId')}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            >
              <option value="">None</option>
              {(suppliersQuery.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.businessName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="inv-cost" className="block text-xs font-semibold">
              Unit Cost Snapshot (INR)
            </label>
            <input
              id="inv-cost"
              type="number"
              step="0.01"
              {...register('unitCost')}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="inv-notes" className="block text-xs font-semibold">
              Notes
            </label>
            <input
              id="inv-notes"
              {...register('notes')}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
          </div>
          <div className="flex items-end">
            <Button type="submit" className="w-full" isLoading={adjustMutation.isPending}>
              Commit Movement
            </Button>
          </div>
        </div>
      </form>

      <section>
        <h2 className="mb-3 font-display text-2xl text-ink-primary">Current Stock Balances</h2>
        <AdminStateBox
          isLoading={stockQuery.isLoading}
          error={stockQuery.error instanceof Error ? stockQuery.error : null}
          isEmpty={(stockQuery.data ?? []).length === 0}
          emptyTitle="No stock balances yet"
        >
          <div className="overflow-x-auto rounded-card border border-line-subtle bg-surface-pearl shadow-soft">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line-subtle bg-surface-sand/60 text-xs uppercase text-ink-secondary">
                <tr>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">On Hand</th>
                  <th className="px-4 py-3">Reserved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle">
                {(stockQuery.data ?? []).map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3 font-mono text-xs">{s.sku}</td>
                    <td className="px-4 py-3">
                      {s.productName} ({s.variantLabel})
                    </td>
                    <td className="px-4 py-3 text-xs">{s.locationName}</td>
                    <td className="px-4 py-3 font-semibold">{s.quantityOnHand}</td>
                    <td className="px-4 py-3 text-xs">{s.quantityReserved}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </AdminStateBox>
      </section>

      <section>
        <h2 className="mb-3 font-display text-2xl text-ink-primary">Append-Only Movement Ledger</h2>
        <AdminStateBox
          isLoading={movementsQuery.isLoading}
          error={movementsQuery.error instanceof Error ? movementsQuery.error : null}
          isEmpty={(movementsQuery.data ?? []).length === 0}
          emptyTitle="No stock movements logged"
        >
          <div className="overflow-x-auto rounded-card border border-line-subtle bg-surface-pearl shadow-soft">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line-subtle bg-surface-sand/60 text-xs uppercase text-ink-secondary">
                <tr>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Delta</th>
                  <th className="px-4 py-3">Balance</th>
                  <th className="px-4 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle">
                {(movementsQuery.data ?? []).map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3 font-mono text-xs">{m.sku}</td>
                    <td className="px-4 py-3 text-xs">{m.movementType}</td>
                    <td className="px-4 py-3">
                      <AdminBadge tone={m.quantityDelta > 0 ? 'success' : 'warning'}>
                        {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                      </AdminBadge>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {m.balanceBefore} &rarr; <strong>{m.balanceAfter}</strong>
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-secondary">{m.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </AdminStateBox>
      </section>
    </div>
  );
}
