import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@/components/Button';
import { formatMoney } from '@/lib/adminRules';
import { couponSchema } from '@/lib/adminValidators';
import { createCoupon, listCoupons, toggleCouponActive } from '@/services/adminService';
import { useAdminAuth } from '../adminAuthContextValue';
import { AdminBadge, AdminPageHeader, AdminStateBox } from '../components/AdminUi';

type CouponValues = z.output<typeof couponSchema>;

export function AdminCouponsPage() {
  const { user } = useAdminAuth();
  const queryClient = useQueryClient();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const couponsQuery = useQuery({ queryKey: ['admin', 'coupons'], queryFn: listCoupons });
  const { register, handleSubmit, reset } = useForm({
    resolver: zodResolver(couponSchema),
    defaultValues: {
      discountType: 'percentage',
      minOrderAmount: 0,
      firstOrderOnly: false,
      isActive: true,
    },
  });

  const createMutation = useMutation({
    mutationFn: (v: CouponValues) =>
      createCoupon(
        {
          code: v.code,
          title: v.title,
          description: v.description,
          discountType: v.discountType,
          discountValue: v.discountValue,
          minOrderAmount: v.minOrderAmount,
          maxDiscountAmount:
            typeof v.maxDiscountAmount === 'number' ? v.maxDiscountAmount : undefined,
          usageLimit: typeof v.usageLimit === 'number' ? v.usageLimit : undefined,
          firstOrderOnly: v.firstOrderOnly,
          isActive: v.isActive,
        },
        user?.email ?? 'admin',
      ),
    onSuccess: () => {
      setErrorMsg(null);
      reset();
      queryClient.invalidateQueries({ queryKey: ['admin', 'coupons'] });
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Save failed'),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      toggleCouponActive(id, isActive, user?.email ?? 'admin'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'coupons'] }),
  });

  return (
    <div>
      <AdminPageHeader
        title="Coupons & Promotions"
        description="Evaluated server-side via validate_coupon_code RPC with numeric precision."
      />

      {errorMsg && (
        <div role="alert" className="mb-4 rounded-btn bg-[#FBEBEC] p-3 text-xs text-status-error">
          {errorMsg}
        </div>
      )}

      <form
        onSubmit={handleSubmit((v) => createMutation.mutate(v))}
        className="mb-8 rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft"
      >
        <h2 className="font-display text-2xl text-ink-primary">Create Coupon</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="c-code" className="block text-xs font-semibold">
              Code
            </label>
            <input
              id="c-code"
              {...register('code')}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm uppercase"
            />
          </div>
          <div>
            <label htmlFor="c-title" className="block text-xs font-semibold">
              Title
            </label>
            <input
              id="c-title"
              {...register('title')}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="c-type" className="block text-xs font-semibold">
              Type
            </label>
            <select
              id="c-type"
              {...register('discountType')}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            >
              <option value="percentage">Percentage (%)</option>
              <option value="fixed">Fixed (INR)</option>
            </select>
          </div>
          <div>
            <label htmlFor="c-val" className="block text-xs font-semibold">
              Value
            </label>
            <input
              id="c-val"
              type="number"
              step="0.01"
              {...register('discountValue')}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="c-min" className="block text-xs font-semibold">
              Min Order (INR)
            </label>
            <input
              id="c-min"
              type="number"
              step="0.01"
              {...register('minOrderAmount')}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="c-cap" className="block text-xs font-semibold">
              Max Cap (INR, optional)
            </label>
            <input
              id="c-cap"
              type="number"
              step="0.01"
              {...register('maxDiscountAmount')}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
          </div>
        </div>
        <div className="mt-4 flex justify-end">
          <Button type="submit" isLoading={createMutation.isPending}>
            Save Coupon
          </Button>
        </div>
      </form>

      <AdminStateBox
        isLoading={couponsQuery.isLoading}
        error={couponsQuery.error instanceof Error ? couponsQuery.error : null}
        isEmpty={(couponsQuery.data ?? []).length === 0}
        emptyTitle="No coupons configured"
      >
        <div className="overflow-x-auto rounded-card border border-line-subtle bg-surface-pearl shadow-soft">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line-subtle bg-surface-sand/60 text-xs uppercase text-ink-secondary">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Discount</th>
                <th className="px-4 py-3">Min Order</th>
                <th className="px-4 py-3">Uses</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-subtle">
              {(couponsQuery.data ?? []).map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-mono font-semibold">{c.code}</td>
                  <td className="px-4 py-3">
                    {c.discountType === 'percentage'
                      ? `${c.discountValue}%`
                      : formatMoney(c.discountValue, c.currency)}
                  </td>
                  <td className="px-4 py-3">{formatMoney(c.minOrderAmount, c.currency)}</td>
                  <td className="px-4 py-3">
                    {c.usedCount}
                    {c.usageLimit !== null ? ` / ${c.usageLimit}` : ''}
                  </td>
                  <td className="px-4 py-3">
                    <AdminBadge tone={c.isActive ? 'success' : 'neutral'}>
                      {c.isActive ? 'Active' : 'Paused'}
                    </AdminBadge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleMutation.mutate({ id: c.id, isActive: !c.isActive })}
                      className="text-xs font-semibold text-brand-burgundy hover:underline"
                    >
                      {c.isActive ? 'Pause' : 'Activate'}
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
