import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@/components/Button';
import { supplierSchema } from '@/lib/adminValidators';
import {
  createSupplier,
  linkProductSupplier,
  listProducts,
  listProductSupplierLinks,
  listSuppliers,
} from '@/services/adminService';
import { useAdminAuth } from '../adminAuthContextValue';
import { AdminBadge, AdminPageHeader, AdminStateBox } from '../components/AdminUi';

type SupplierValues = z.output<typeof supplierSchema>;

export function AdminSuppliersPage() {
  const { user } = useAdminAuth();
  const queryClient = useQueryClient();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [linkProductId, setLinkProductId] = useState('');
  const [linkSupplierId, setLinkSupplierId] = useState('');
  const [linkCost, setLinkCost] = useState('');

  const suppliersQuery = useQuery({ queryKey: ['admin', 'suppliers'], queryFn: listSuppliers });
  const linksQuery = useQuery({
    queryKey: ['admin', 'product-suppliers'],
    queryFn: listProductSupplierLinks,
  });
  const productsQuery = useQuery({ queryKey: ['admin', 'products'], queryFn: listProducts });

  const { register, handleSubmit, reset } = useForm({
    resolver: zodResolver(supplierSchema),
    defaultValues: { isActive: true },
  });

  const createMutation = useMutation({
    mutationFn: (v: SupplierValues) =>
      createSupplier(
        {
          businessName: v.businessName,
          contactName: v.contactName,
          phone: v.phone,
          email: v.email ?? '',
          address: v.address,
          taxIdentifier: v.taxIdentifier,
          notes: v.notes,
          isActive: v.isActive,
        },
        user?.email ?? 'admin',
      ),
    onSuccess: () => {
      setErrorMsg(null);
      reset();
      queryClient.invalidateQueries({ queryKey: ['admin', 'suppliers'] });
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Save failed'),
  });

  const linkMutation = useMutation({
    mutationFn: () =>
      linkProductSupplier(
        {
          productId: linkProductId,
          supplierId: linkSupplierId,
          supplierSku: '',
          lastUnitCost: linkCost ? Number(linkCost) : undefined,
          isPrimary: true,
        },
        user?.email ?? 'admin',
      ),
    onSuccess: () => {
      setLinkCost('');
      queryClient.invalidateQueries({ queryKey: ['admin', 'product-suppliers'] });
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Link failed'),
  });

  return (
    <div className="space-y-8">
      <AdminPageHeader
        title="Suppliers & Dealers"
        description="Procurement contacts and product-supplier sourcing links (internal procurement only, not marketplace sellers)."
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
        <h2 className="font-display text-2xl text-ink-primary">Add Supplier / Dealer</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="sup-biz" className="block text-xs font-semibold">
              Business Name
            </label>
            <input
              id="sup-biz"
              {...register('businessName')}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="sup-contact" className="block text-xs font-semibold">
              Contact Name
            </label>
            <input
              id="sup-contact"
              {...register('contactName')}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="sup-phone" className="block text-xs font-semibold">
              Phone
            </label>
            <input
              id="sup-phone"
              {...register('phone')}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="sup-email" className="block text-xs font-semibold">
              Email
            </label>
            <input
              id="sup-email"
              type="email"
              {...register('email')}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="sup-addr" className="block text-xs font-semibold">
              Address
            </label>
            <input
              id="sup-addr"
              {...register('address')}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
          </div>
          <div className="flex items-end">
            <Button type="submit" className="w-full" isLoading={createMutation.isPending}>
              Save Supplier
            </Button>
          </div>
        </div>
      </form>

      <div className="rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft">
        <h2 className="font-display text-2xl text-ink-primary">Link Product to Supplier</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-4">
          <select
            aria-label="Select product"
            value={linkProductId}
            onChange={(e) => setLinkProductId(e.target.value)}
            className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
          >
            <option value="">Select product</option>
            {(productsQuery.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Select supplier"
            value={linkSupplierId}
            onChange={(e) => setLinkSupplierId(e.target.value)}
            className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
          >
            <option value="">Select supplier</option>
            {(suppliersQuery.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.businessName}
              </option>
            ))}
          </select>
          <input
            type="number"
            step="0.01"
            placeholder="Last Unit Cost (INR)"
            value={linkCost}
            onChange={(e) => setLinkCost(e.target.value)}
            className="h-10 rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
          />
          <Button
            disabled={!linkProductId || !linkSupplierId}
            isLoading={linkMutation.isPending}
            onClick={() => linkMutation.mutate()}
          >
            Save Link
          </Button>
        </div>
      </div>

      <AdminStateBox
        isLoading={suppliersQuery.isLoading}
        error={suppliersQuery.error instanceof Error ? suppliersQuery.error : null}
        isEmpty={(suppliersQuery.data ?? []).length === 0}
        emptyTitle="No suppliers added yet"
      >
        <div className="overflow-x-auto rounded-card border border-line-subtle bg-surface-pearl shadow-soft">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line-subtle bg-surface-sand/60 text-xs uppercase text-ink-secondary">
              <tr>
                <th className="px-4 py-3">Business</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Email / Phone</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-subtle">
              {(suppliersQuery.data ?? []).map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3 font-semibold">{s.businessName}</td>
                  <td className="px-4 py-3 text-xs">{s.contactName || '—'}</td>
                  <td className="px-4 py-3 text-xs">
                    {[s.email, s.phone].filter(Boolean).join(' · ') || '—'}
                  </td>
                  <td className="px-4 py-3">
                    <AdminBadge tone={s.isActive ? 'success' : 'neutral'}>
                      {s.isActive ? 'Active' : 'Inactive'}
                    </AdminBadge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AdminStateBox>

      {(linksQuery.data ?? []).length > 0 && (
        <div className="rounded-card border border-line-subtle bg-surface-pearl p-5 text-sm">
          <h3 className="font-semibold">Product-Supplier Links</h3>
          <ul className="mt-2 divide-y divide-line-subtle">
            {(linksQuery.data ?? []).map((l) => (
              <li key={l.id} className="flex justify-between py-2 text-xs">
                <span>
                  {l.productName} &larr; <strong>{l.supplierName}</strong>
                </span>
                <span>{l.lastUnitCost !== null ? `INR ${l.lastUnitCost}` : '—'}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
