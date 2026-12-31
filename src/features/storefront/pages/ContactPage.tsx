import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@/components/Button';
import { EditorialSectionHeader } from '@/components/LuxuryDivider';
import { supportEnquirySchema } from '@/lib/storefrontValidators';
import { submitSupportEnquiry } from '@/services/storefrontService';
import { useCustomer } from '../context/customerContextValue';

type SupportValues = z.output<typeof supportEnquirySchema>;

export function ContactPage() {
  const { customer } = useCustomer();
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(supportEnquirySchema),
    defaultValues: {
      customerName: customer?.fullName ?? '',
      customerEmail: customer?.email ?? '',
      customerPhone: customer?.phone ?? '',
      subject: '',
      message: '',
    },
  });

  const submitMutation = useMutation({
    mutationFn: (v: SupportValues) => submitSupportEnquiry(v),
    onSuccess: () => {
      setErrorMsg(null);
      setSubmittedMsg(
        'Your enquiry has been recorded for ANEXIA Client Care. An admin team member will review it in the Support queue.',
      );
      reset();
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Unable to send enquiry'),
  });

  return (
    <section className="mx-auto max-w-2xl space-y-6 px-4 py-12 sm:px-6">
      <EditorialSectionHeader
        eyebrow="Client Care"
        title="Contact ANEXIA"
        subtitle="Send an order, ingredient, or general support enquiry directly to our team."
        align="left"
        headingLevel="h1"
      />

      {submittedMsg && (
        <div
          role="status"
          className="rounded-card border border-status-success/40 bg-[#EDF6F1] p-4 text-sm text-status-success"
        >
          {submittedMsg}
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="rounded-btn bg-[#FBEBEC] p-3 text-xs text-status-error">
          {errorMsg}
        </div>
      )}

      <form
        onSubmit={handleSubmit((v) => submitMutation.mutate(v))}
        className="space-y-4 rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft"
        noValidate
      >
        <div>
          <label htmlFor="sup-name" className="block text-xs font-semibold">
            Full Name *
          </label>
          <input
            id="sup-name"
            {...register('customerName')}
            className="mt-1 h-11 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
          />
          {errors.customerName && (
            <p className="mt-1 text-xs text-status-error">{errors.customerName.message}</p>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="sup-email" className="block text-xs font-semibold">
              Email Address *
            </label>
            <input
              id="sup-email"
              type="email"
              {...register('customerEmail')}
              className="mt-1 h-11 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
            {errors.customerEmail && (
              <p className="mt-1 text-xs text-status-error">{errors.customerEmail.message}</p>
            )}
          </div>
          <div>
            <label htmlFor="sup-phone" className="block text-xs font-semibold">
              Mobile Number (optional)
            </label>
            <input
              id="sup-phone"
              {...register('customerPhone')}
              className="mt-1 h-11 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
            {errors.customerPhone && (
              <p className="mt-1 text-xs text-status-error">{errors.customerPhone.message}</p>
            )}
          </div>
        </div>
        <div>
          <label htmlFor="sup-sub" className="block text-xs font-semibold">
            Subject *
          </label>
          <input
            id="sup-sub"
            {...register('subject')}
            className="mt-1 h-11 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
          />
          {errors.subject && (
            <p className="mt-1 text-xs text-status-error">{errors.subject.message}</p>
          )}
        </div>
        <div>
          <label htmlFor="sup-msg" className="block text-xs font-semibold">
            Message *
          </label>
          <textarea
            id="sup-msg"
            rows={4}
            {...register('message')}
            className="mt-1 w-full rounded-btn border border-line-strong bg-surface-ivory p-3 text-sm"
          />
          {errors.message && (
            <p className="mt-1 text-xs text-status-error">{errors.message.message}</p>
          )}
        </div>
        <Button type="submit" isLoading={submitMutation.isPending}>
          Send Enquiry
        </Button>
      </form>
    </section>
  );
}
