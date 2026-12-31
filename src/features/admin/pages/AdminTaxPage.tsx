import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@/components/Button';
import { evaluateGstSetupReadiness } from '@/lib/gstEngine';
import { invoiceSettingsSchema, taxProfileSchema, taxRateSchema } from '@/lib/adminValidators';
import {
  createTaxProfile,
  createTaxRate,
  listTaxData,
  saveInvoiceSettings,
} from '@/services/adminService';
import { useAdminAuth } from '../adminAuthContextValue';
import { AdminPageHeader, AdminStateBox } from '../components/AdminUi';

type ProfileValues = z.output<typeof taxProfileSchema>;
type RateValues = z.output<typeof taxRateSchema>;
type InvoiceValues = z.output<typeof invoiceSettingsSchema>;

export function AdminTaxPage() {
  const { user } = useAdminAuth();
  const queryClient = useQueryClient();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const taxQuery = useQuery({ queryKey: ['admin', 'tax'], queryFn: listTaxData });

  const profileForm = useForm({ resolver: zodResolver(taxProfileSchema) });
  const rateForm = useForm({ resolver: zodResolver(taxRateSchema) });
  const invoiceForm = useForm({ resolver: zodResolver(invoiceSettingsSchema) });

  useEffect(() => {
    if (taxQuery.data?.invoiceSettings) {
      invoiceForm.reset(taxQuery.data.invoiceSettings);
    }
  }, [taxQuery.data?.invoiceSettings, invoiceForm]);

  const profileMutation = useMutation({
    mutationFn: (v: ProfileValues) => createTaxProfile(v, user?.email ?? 'admin'),
    onSuccess: () => {
      setErrorMsg(null);
      profileForm.reset();
      queryClient.invalidateQueries({ queryKey: ['admin', 'tax'] });
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Save failed'),
  });

  const rateMutation = useMutation({
    mutationFn: (v: RateValues) => createTaxRate(v, user?.email ?? 'admin'),
    onSuccess: () => {
      setErrorMsg(null);
      rateForm.reset();
      queryClient.invalidateQueries({ queryKey: ['admin', 'tax'] });
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Save failed'),
  });

  const invoiceMutation = useMutation({
    mutationFn: (v: InvoiceValues) => saveInvoiceSettings(v, user?.email ?? 'admin'),
    onSuccess: () => {
      setErrorMsg(null);
      queryClient.invalidateQueries({ queryKey: ['admin', 'tax'] });
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Save failed'),
  });

  return (
    <div className="space-y-8">
      <AdminPageHeader
        title="Tax (GST / CGST / SGST / IGST) & Invoice Settings"
        description="Configurable tax profiles and invoice numbering. Zero GST rates or registration status are assumed; configure only after qualified Indian tax verification."
      />

      {errorMsg && (
        <div role="alert" className="rounded-btn bg-[#FBEBEC] p-3 text-xs text-status-error">
          {errorMsg}
        </div>
      )}

      <AdminStateBox
        isLoading={taxQuery.isLoading}
        error={taxQuery.error instanceof Error ? taxQuery.error : null}
        isEmpty={!taxQuery.data}
        emptyTitle="Tax configuration unavailable"
      >
        {taxQuery.data && (
          <div className="space-y-8">
            <form
              onSubmit={profileForm.handleSubmit((v) => profileMutation.mutate(v))}
              className="rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft"
            >
              <h2 className="font-display text-2xl text-ink-primary">
                Create Tax Profile (HSN/SAC)
              </h2>
              <div className="mt-4 grid gap-4 md:grid-cols-3">
                <input
                  placeholder="Profile Name"
                  {...profileForm.register('name')}
                  className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                />
                <input
                  placeholder="HSN / SAC Code (optional)"
                  {...profileForm.register('hsnSacCode')}
                  className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                />
                <Button type="submit" isLoading={profileMutation.isPending}>
                  Add Tax Profile
                </Button>
              </div>
            </form>

            <form
              onSubmit={rateForm.handleSubmit((v) => rateMutation.mutate(v))}
              className="rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft"
            >
              <h2 className="font-display text-2xl text-ink-primary">
                Add Effective-Dated Component Rate (CGST / SGST / IGST)
              </h2>
              <div className="mt-4 grid gap-4 md:grid-cols-4">
                <select
                  aria-label="Tax profile"
                  {...rateForm.register('taxProfileId')}
                  className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                >
                  <option value="">Select tax profile</option>
                  {taxQuery.data.profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Tax component"
                  {...rateForm.register('taxComponentId')}
                  className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                >
                  <option value="">Select component</option>
                  {taxQuery.data.components.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.01"
                  placeholder="Rate %"
                  {...rateForm.register('ratePercent')}
                  className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                />
                <input
                  type="date"
                  aria-label="Effective from date"
                  {...rateForm.register('effectiveFrom')}
                  className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                />
              </div>
              <div className="mt-4 flex justify-end">
                <Button type="submit" isLoading={rateMutation.isPending}>
                  Save Tax Rate
                </Button>
              </div>
              {taxQuery.data.rates.length > 0 && (
                <ul className="mt-4 divide-y divide-line-subtle text-xs">
                  {taxQuery.data.rates.map((r) => (
                    <li key={r.id} className="flex justify-between py-2">
                      <span>
                        {r.taxProfileName} · <strong>{r.componentCode}</strong>
                      </span>
                      <span>
                        {r.ratePercent}% (from {r.effectiveFrom})
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </form>

            <form
              onSubmit={invoiceForm.handleSubmit((v) => invoiceMutation.mutate(v))}
              className="rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft"
            >
              <h2 className="font-display text-2xl text-ink-primary">Invoice &amp; GST Identity</h2>
              <div className="rounded-btn border border-line-subtle bg-surface-ivory p-3 text-xs">
                {(() => {
                  const readiness = evaluateGstSetupReadiness({
                    gstRegistrationStatus:
                      invoiceForm.watch('gstRegistrationStatus') ?? 'pending_verification',
                    legalEntityName: invoiceForm.watch('legalEntityName') ?? '',
                    gstin: invoiceForm.watch('gstin') ?? '',
                    registeredState: invoiceForm.watch('registeredState') ?? '',
                    registeredAddress: invoiceForm.watch('registeredAddress') ?? '',
                    activeRateCount: (taxQuery.data?.rates ?? []).filter((r) => r.isActive).length,
                  });
                  return readiness.ready ? (
                    <p className="font-semibold text-status-success">
                      GST Setup Complete — India GST calculation active on verified invoices.
                    </p>
                  ) : (
                    <div>
                      <p className="font-semibold text-brand-burgundy">
                        GST Tax Charging Inactive — Complete checklist before switching to
                        registered_regular:
                      </p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-ink-secondary">
                        {readiness.blockers.map((b) => (
                          <li key={b}>{b}</li>
                        ))}
                      </ul>
                    </div>
                  );
                })()}
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-3">
                <div>
                  <label htmlFor="inv-reg" className="block text-xs font-semibold">
                    GST Registration Status
                  </label>
                  <select
                    id="inv-reg"
                    {...invoiceForm.register('gstRegistrationStatus')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  >
                    <option value="pending_verification">Pending Professional Verification</option>
                    <option value="unregistered">Unregistered</option>
                    <option value="registered_regular">Registered (Regular)</option>
                    <option value="registered_composition">Registered (Composition)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="inv-gstin" className="block text-xs font-semibold">
                    GSTIN (if registered)
                  </label>
                  <input
                    id="inv-gstin"
                    {...invoiceForm.register('gstin')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="inv-prefix" className="block text-xs font-semibold">
                    Invoice Prefix
                  </label>
                  <input
                    id="inv-prefix"
                    {...invoiceForm.register('invoicePrefix')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="inv-legal-entity" className="block text-xs font-semibold">
                    Legal Entity Name
                  </label>
                  <input
                    id="inv-legal-entity"
                    {...invoiceForm.register('legalEntityName')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="inv-reg-state" className="block text-xs font-semibold">
                    Registered Seller State
                  </label>
                  <input
                    id="inv-reg-state"
                    placeholder="e.g. Maharashtra"
                    {...invoiceForm.register('registeredState')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="inv-pricing-mode" className="block text-xs font-semibold">
                    Product Tax Pricing Mode
                  </label>
                  <select
                    id="inv-pricing-mode"
                    {...invoiceForm.register('taxPricingMode')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  >
                    <option value="exclusive">Tax-Exclusive (GST added on top)</option>
                    <option value="inclusive">Tax-Inclusive (MRP includes GST)</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label htmlFor="inv-reg-address" className="block text-xs font-semibold">
                    Registered Business Address (for Invoices)
                  </label>
                  <input
                    id="inv-reg-address"
                    {...invoiceForm.register('registeredAddress')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="inv-trigger" className="block text-xs font-semibold">
                    Invoice Trigger
                  </label>
                  <select
                    id="inv-trigger"
                    {...invoiceForm.register('invoiceTrigger')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  >
                    <option value="payment_captured">On Verified Payment Capture</option>
                    <option value="order_confirmed">On Order Confirmation (incl. COD)</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 text-xs font-medium md:col-span-2">
                  <input type="checkbox" {...invoiceForm.register('shippingTaxable')} />
                  Apply GST to Shipping Charges
                </label>
                <div>
                  <label htmlFor="inv-ship-gst" className="block text-xs font-semibold">
                    Shipping GST Rate (%)
                  </label>
                  <input
                    id="inv-ship-gst"
                    type="number"
                    min={0}
                    max={100}
                    step="0.01"
                    {...invoiceForm.register('shippingGstRate')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                </div>
                <div className="md:col-span-3">
                  <label htmlFor="inv-footer-note" className="block text-xs font-semibold">
                    Invoice Footer Note
                  </label>
                  <input
                    id="inv-footer-note"
                    {...invoiceForm.register('footerNote')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                </div>
              </div>
              <div className="mt-4 flex justify-end">
                <Button type="submit" isLoading={invoiceMutation.isPending}>
                  Save Invoice Settings
                </Button>
              </div>
            </form>
          </div>
        )}
      </AdminStateBox>
    </div>
  );
}
