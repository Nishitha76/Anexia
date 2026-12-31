import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@/components/Button';
import { storeSettingsSchema } from '@/lib/adminValidators';
import { getStoreSettings, saveStoreSettings } from '@/services/adminService';
import { useAdminAuth } from '../adminAuthContextValue';
import { AdminPageHeader, AdminStateBox } from '../components/AdminUi';

type StoreSettingsValues = z.output<typeof storeSettingsSchema>;

export function AdminStoreSettingsPage() {
  const { user } = useAdminAuth();
  const queryClient = useQueryClient();
  const [savedNotice, setSavedNotice] = useState(false);

  const settingsQuery = useQuery({
    queryKey: ['admin', 'store-settings'],
    queryFn: getStoreSettings,
  });

  const { register, handleSubmit, reset } = useForm({
    resolver: zodResolver(storeSettingsSchema),
  });

  useEffect(() => {
    if (settingsQuery.data) {
      reset(settingsQuery.data);
    }
  }, [settingsQuery.data, reset]);

  const saveMutation = useMutation({
    mutationFn: (v: StoreSettingsValues) =>
      saveStoreSettings(
        {
          ...v,
          supportEmail: v.supportEmail ?? '',
        },
        user?.email ?? 'admin',
      ),
    onSuccess: () => {
      setSavedNotice(true);
      queryClient.invalidateQueries({ queryKey: ['admin', 'store-settings'] });
    },
  });

  return (
    <div>
      <AdminPageHeader
        title="Store Settings"
        description="Brand identity, legal entity name, support contacts, currency (INR), locale, timezone, and SEO defaults."
      />

      <AdminStateBox
        isLoading={settingsQuery.isLoading}
        error={settingsQuery.error instanceof Error ? settingsQuery.error : null}
        isEmpty={!settingsQuery.data}
        emptyTitle="Store settings unavailable"
      >
        <form
          onSubmit={handleSubmit((v) => {
            setSavedNotice(false);
            saveMutation.mutate(v);
          })}
          className="rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft"
        >
          {savedNotice && (
            <p role="status" className="mb-4 text-xs font-semibold text-status-success">
              Store settings updated and audited.
            </p>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="st-name" className="block text-xs font-semibold">
                Store Name
              </label>
              <input
                id="st-name"
                {...register('storeName')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="st-legal" className="block text-xs font-semibold">
                Legal Business Name
              </label>
              <input
                id="st-legal"
                {...register('legalBusinessName')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="st-addr" className="block text-xs font-semibold">
                Registered Business Address
              </label>
              <input
                id="st-addr"
                {...register('businessAddressText')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="st-email" className="block text-xs font-semibold">
                Support Email
              </label>
              <input
                id="st-email"
                type="email"
                {...register('supportEmail')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="st-phone" className="block text-xs font-semibold">
                Support Phone
              </label>
              <input
                id="st-phone"
                {...register('supportPhone')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="st-curr" className="block text-xs font-semibold">
                Currency
              </label>
              <input
                id="st-curr"
                {...register('defaultCurrency')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm uppercase"
              />
            </div>
            <div>
              <label htmlFor="st-tz" className="block text-xs font-semibold">
                Timezone
              </label>
              <input
                id="st-tz"
                {...register('timezone')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="st-seo" className="block text-xs font-semibold">
                SEO Default Title
              </label>
              <input
                id="st-seo"
                {...register('seoDefaultTitle')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="st-note" className="block text-xs font-semibold">
                Setup Status Note
              </label>
              <input
                id="st-note"
                {...register('setupStatusNote')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
            </div>
          </div>
          <div className="mt-5 flex justify-end">
            <Button type="submit" isLoading={saveMutation.isPending}>
              Save Store Settings
            </Button>
          </div>
        </form>
      </AdminStateBox>
    </div>
  );
}
