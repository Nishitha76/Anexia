import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@/components/Button';
import { slugify } from '@/lib/adminRules';
import { brandSchema } from '@/lib/adminValidators';
import { createBrand, listBrands, toggleBrandActive } from '@/services/adminService';
import { useAdminAuth } from '../adminAuthContextValue';
import { AdminBadge, AdminPageHeader, AdminStateBox } from '../components/AdminUi';

type BrandValues = z.output<typeof brandSchema>;

export function AdminBrandsPage() {
  const { user } = useAdminAuth();
  const queryClient = useQueryClient();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);

  const brandsQuery = useQuery({ queryKey: ['admin', 'brands'], queryFn: listBrands });
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(brandSchema),
    defaultValues: { name: '', slug: '', description: '', isActive: true },
  });

  const createMutation = useMutation({
    mutationFn: (v: BrandValues) => createBrand(v, user?.email ?? 'admin'),
    onSuccess: () => {
      setErrorMsg(null);
      setSlugTouched(false);
      reset({ name: '', slug: '', description: '', isActive: true });
      queryClient.invalidateQueries({ queryKey: ['admin', 'brands'] });
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Save failed'),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      toggleBrandActive(id, isActive, user?.email ?? 'admin'),
    onSuccess: () => {
      setErrorMsg(null);
      queryClient.invalidateQueries({ queryKey: ['admin', 'brands'] });
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Status update failed'),
  });

  return (
    <div>
      <AdminPageHeader
        title="Brands"
        description="Single-brand store identity (ANEXIA) and approved internal product lines (not a multi-vendor marketplace)."
      />

      {errorMsg && (
        <div role="alert" className="mb-4 rounded-btn bg-[#FBEBEC] p-3 text-xs text-status-error">
          {errorMsg}
        </div>
      )}

      <form
        onSubmit={handleSubmit((v) => createMutation.mutate(v))}
        className="mb-8 rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft"
        noValidate
      >
        <h2 className="font-display text-2xl text-ink-primary">Add Brand Line</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="br-name" className="block text-xs font-semibold">
              Brand Name
            </label>
            <input
              id="br-name"
              {...register('name', {
                onChange: (e) => {
                  if (!slugTouched) {
                    setValue('slug', slugify(e.target.value), { shouldValidate: true });
                  }
                },
              })}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
            {errors.name && <p className="mt-1 text-xs text-status-error">{errors.name.message}</p>}
          </div>
          <div>
            <label htmlFor="br-slug" className="block text-xs font-semibold">
              Slug
            </label>
            <input
              id="br-slug"
              {...register('slug', {
                onChange: () => setSlugTouched(true),
              })}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
            {errors.slug && <p className="mt-1 text-xs text-status-error">{errors.slug.message}</p>}
          </div>
          <div className="flex items-end">
            <Button type="submit" className="w-full" isLoading={createMutation.isPending}>
              Save Brand
            </Button>
          </div>
        </div>
      </form>

      <AdminStateBox
        isLoading={brandsQuery.isLoading}
        error={brandsQuery.error instanceof Error ? brandsQuery.error : null}
        isEmpty={(brandsQuery.data ?? []).length === 0}
        emptyTitle="No brands configured"
      >
        <div className="overflow-x-auto rounded-card border border-line-subtle bg-surface-pearl shadow-soft">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line-subtle bg-surface-sand/60 text-xs uppercase text-ink-secondary">
              <tr>
                <th className="px-4 py-3">Brand</th>
                <th className="px-4 py-3">Slug</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-subtle">
              {(brandsQuery.data ?? []).map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-3 font-semibold">{b.name}</td>
                  <td className="px-4 py-3 font-mono text-xs">{b.slug}</td>
                  <td className="px-4 py-3 text-xs">
                    {b.isStoreBrand ? 'Store Brand' : 'Line / Collection'}
                  </td>
                  <td className="px-4 py-3">
                    <AdminBadge tone={b.isActive ? 'success' : 'neutral'}>
                      {b.isActive ? 'Active' : 'Inactive'}
                    </AdminBadge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleMutation.mutate({ id: b.id, isActive: !b.isActive })}
                      className="text-xs font-semibold text-brand-burgundy hover:underline"
                    >
                      {b.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AdminStateBox>
    </div>
  );
}
