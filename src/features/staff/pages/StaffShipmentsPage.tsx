import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@/components/Button';
import { staffShipmentUpdateSchema } from '@/lib/staffValidators';
import { listStaffShipments, updateStaffShipment } from '@/services/staffService';
import type { StaffShipmentRecord } from '@/types/staff';
import { useStaffAuth } from '../staffAuthContextValue';
import {
  StaffAccessDenied,
  StaffBadge,
  StaffPageHeader,
  StaffStateBox,
} from '../components/StaffUi';

type ShipmentFormValues = z.input<typeof staffShipmentUpdateSchema>;

export function StaffShipmentsPage() {
  const { canAny } = useStaffAuth();
  const queryClient = useQueryClient();
  const [editingOrder, setEditingOrder] = useState<StaffShipmentRecord | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const allowed = canAny(['shipments.view', 'shipments.dispatch', 'shipping.manage']);
  const canDispatch = canAny(['shipments.dispatch', 'shipping.manage', 'orders.manage']);

  const shipmentsQuery = useQuery({
    queryKey: ['staff', 'shipments'],
    queryFn: listStaffShipments,
    enabled: allowed,
  });

  const form = useForm<ShipmentFormValues>({
    resolver: zodResolver(staffShipmentUpdateSchema),
    defaultValues: {
      status: 'dispatched',
      carrierName: '',
      trackingNumber: '',
      trackingUrl: '',
      location: '',
      notes: '',
    },
  });

  const saveMutation = useMutation({
    mutationFn: (values: ShipmentFormValues) => {
      if (!editingOrder) throw new Error('Select a shipment first');
      const parsed = staffShipmentUpdateSchema.parse(values);
      return updateStaffShipment({
        orderId: editingOrder.orderId,
        ...parsed,
      });
    },
    onSuccess: () => {
      setActionError(null);
      setEditingOrder(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['staff', 'shipments'] });
      void queryClient.invalidateQueries({ queryKey: ['staff', 'orders'] });
      void queryClient.invalidateQueries({ queryKey: ['staff', 'work-summary'] });
    },
    onError: (err) => setActionError(err instanceof Error ? err.message : 'Shipment update failed'),
  });

  const startEdit = (row: StaffShipmentRecord) => {
    setActionError(null);
    setEditingOrder(row);
    form.reset({
      status:
        row.shipmentStatus === 'returned' || row.shipmentStatus === 'failed_delivery'
          ? 'in_transit'
          : row.shipmentStatus,
      carrierName: row.carrierName,
      trackingNumber: row.trackingNumber,
      trackingUrl: row.trackingUrl,
      location: '',
      notes: row.notes,
    });
  };

  if (!allowed) {
    return <StaffAccessDenied permissionLabel="shipments.view" />;
  }

  return (
    <div className="space-y-6">
      <StaffPageHeader
        title="Shipments & Manual Dispatch"
        description="Inspect shipment tracking timelines and record manual dispatch details. Store-wide shipping zones and rate rules remain Admin-only."
      />

      {actionError && (
        <div role="alert" className="rounded-btn bg-[#FBEBEC] p-3 text-xs text-status-error">
          {actionError}
        </div>
      )}

      {editingOrder && canDispatch && (
        <form
          onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))}
          className="rounded-card border border-brand-burgundy/40 bg-surface-pearl p-5 shadow-soft"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-xl">Update Shipment · {editingOrder.orderNumber}</h2>
            <button
              type="button"
              onClick={() => setEditingOrder(null)}
              className="text-xs font-semibold text-ink-secondary underline"
            >
              Cancel
            </button>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold">Shipment Status</label>
              <select
                {...form.register('status')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              >
                <option value="pending">Pending</option>
                <option value="label_created">Label Created</option>
                <option value="dispatched">Dispatched</option>
                <option value="in_transit">In Transit</option>
                <option value="delivered">Delivered</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold">Carrier Name *</label>
              <input
                type="text"
                {...form.register('carrierName')}
                placeholder="Manual Courier"
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
              {form.formState.errors.carrierName && (
                <p className="mt-1 text-xs text-status-error">
                  {form.formState.errors.carrierName.message}
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold">Tracking Number *</label>
              <input
                type="text"
                {...form.register('trackingNumber')}
                placeholder="AWB-..."
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
              {form.formState.errors.trackingNumber && (
                <p className="mt-1 text-xs text-status-error">
                  {form.formState.errors.trackingNumber.message}
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold">Tracking URL</label>
              <input
                type="url"
                {...form.register('trackingUrl')}
                placeholder="https://..."
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
              {form.formState.errors.trackingUrl && (
                <p className="mt-1 text-xs text-status-error">
                  {form.formState.errors.trackingUrl.message}
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold">Current Hub / Location</label>
              <input
                type="text"
                {...form.register('location')}
                placeholder="Mumbai Hub"
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Dispatch Notes</label>
              <input
                type="text"
                {...form.register('notes')}
                placeholder="Handed over cleanly"
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
            </div>
          </div>
          <div className="mt-4">
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving Dispatch...' : 'Save Shipment Update'}
            </Button>
          </div>
        </form>
      )}

      <StaffStateBox
        isLoading={shipmentsQuery.isLoading}
        error={shipmentsQuery.error instanceof Error ? shipmentsQuery.error : null}
        isEmpty={(shipmentsQuery.data ?? []).length === 0}
        emptyTitle="No packed or dispatched shipments yet"
        emptyDescription="Packed orders awaiting carrier assignment and active shipments will appear here."
      >
        <div className="space-y-4">
          {(shipmentsQuery.data ?? []).map((row) => (
            <div
              key={row.orderId}
              className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold">{row.orderNumber}</span>
                    <StaffBadge tone="brand">{row.shipmentStatus}</StaffBadge>
                    <StaffBadge tone="neutral">Order: {row.orderStatus}</StaffBadge>
                  </div>
                  <p className="mt-1 text-xs text-ink-secondary">
                    Destination: {row.shippingCity}, {row.shippingState} {row.shippingPostalCode}
                    {row.carrierName ? ` · Carrier: ${row.carrierName}` : ''}
                    {row.trackingNumber ? ` · AWB: ${row.trackingNumber}` : ''}
                  </p>
                  {row.shippingAddressRevealed && (
                    <p className="mt-1.5 text-xs text-ink-primary">
                      Recipient: {row.shippingAddressRevealed.recipientName} (
                      {row.shippingAddressRevealed.phone}) — {row.shippingAddressRevealed.line1},{' '}
                      {row.shippingAddressRevealed.city} {row.shippingAddressRevealed.postalCode}
                    </p>
                  )}
                </div>

                {canDispatch && (
                  <Button
                    variant="secondary"
                    className="min-h-[36px] px-3 text-xs"
                    onClick={() => startEdit(row)}
                  >
                    Update Dispatch
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </StaffStateBox>
    </div>
  );
}
