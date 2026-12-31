import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@/components/Button';
import { slugify } from '@/lib/adminRules';
import { categorySchema } from '@/lib/adminValidators';
import {
  createCategory,
  listCategories,
  toggleCategoryActive,
  updateCategory,
} from '@/services/adminService';
import type { CategoryRecord } from '@/types/admin';
import { useAdminAuth } from '../adminAuthContextValue';
import { AdminBadge, AdminPageHeader, AdminStateBox } from '../components/AdminUi';

type CategoryValues = z.output<typeof categorySchema>;

export function AdminCategoriesPage() {
  const { user } = useAdminAuth();
  const queryClient = useQueryClient();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);

  const categoriesQuery = useQuery({ queryKey: ['admin', 'categories'], queryFn: listCategories });
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(categorySchema),
    defaultValues: {
      name: '',
      slug: '',
      parentId: '',
      description: '',
      sortOrder: 0,
      isActive: true,
    },
  });

  const resetForm = () => {
    setEditingId(null);
    setSlugTouched(false);
    reset({
      name: '',
      slug: '',
      parentId: '',
      description: '',
      sortOrder: 0,
      isActive: true,
    });
  };

  const saveMutation = useMutation({
    mutationFn: (v: CategoryValues) =>
      editingId
        ? updateCategory(editingId, v, user?.email ?? 'admin')
        : createCategory(v, user?.email ?? 'admin'),
    onSuccess: () => {
      setErrorMsg(null);
      resetForm();
      queryClient.invalidateQueries({ queryKey: ['admin', 'categories'] });
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Save failed'),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      toggleCategoryActive(id, isActive, user?.email ?? 'admin'),
    onSuccess: () => {
      setErrorMsg(null);
      queryClient.invalidateQueries({ queryKey: ['admin', 'categories'] });
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Status update failed'),
  });

  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);
  const nameById = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  const orderedCategories = useMemo(() => {
    const parents = categories.filter((c) => !c.parentId);
    const result: CategoryRecord[] = [];
    const seen = new Set<string>();
    for (const parent of parents) {
      result.push(parent);
      seen.add(parent.id);
      for (const child of categories.filter((c) => c.parentId === parent.id)) {
        result.push(child);
        seen.add(child.id);
      }
    }
    for (const remaining of categories) {
      if (!seen.has(remaining.id)) result.push(remaining);
    }
    return result;
  }, [categories]);

  const startEdit = (cat: CategoryRecord) => {
    setErrorMsg(null);
    setEditingId(cat.id);
    setSlugTouched(true);
    reset({
      name: cat.name,
      slug: cat.slug,
      parentId: cat.parentId ?? '',
      description: cat.description,
      sortOrder: cat.sortOrder,
      isActive: cat.isActive,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div>
      <AdminPageHeader
        title="Categories & Hierarchy"
        description="Manage parent categories and subcategories. Circular parent references are blocked in PostgreSQL."
      />

      {errorMsg && (
        <div role="alert" className="mb-4 rounded-btn bg-[#FBEBEC] p-3 text-xs text-status-error">
          {errorMsg}
        </div>
      )}

      <form
        onSubmit={handleSubmit((v) => saveMutation.mutate(v))}
        className="mb-8 rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft"
        noValidate
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-2xl text-ink-primary">
            {editingId ? 'Edit Category / Subcategory' : 'Add Category / Subcategory'}
          </h2>
          {editingId && (
            <Button variant="secondary" className="min-h-[36px] px-3 text-xs" onClick={resetForm}>
              Cancel Edit
            </Button>
          )}
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="cat-name" className="block text-xs font-semibold">
              Name
            </label>
            <input
              id="cat-name"
              placeholder="e.g. Sunscreens"
              {...register('name', {
                onChange: (e) => {
                  if (!slugTouched && !editingId) {
                    setValue('slug', slugify(e.target.value), { shouldValidate: true });
                  }
                },
              })}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
            {errors.name && <p className="mt-1 text-xs text-status-error">{errors.name.message}</p>}
          </div>
          <div>
            <label htmlFor="cat-slug" className="block text-xs font-semibold">
              Slug
            </label>
            <input
              id="cat-slug"
              placeholder="e.g. sunscreens"
              {...register('slug', {
                onChange: () => setSlugTouched(true),
              })}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
            {errors.slug && <p className="mt-1 text-xs text-status-error">{errors.slug.message}</p>}
          </div>
          <div>
            <label htmlFor="cat-parent" className="block text-xs font-semibold">
              Parent Category
            </label>
            <select
              id="cat-parent"
              {...register('parentId')}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            >
              <option value="">Top-level Category</option>
              {categories
                .filter((c) => c.id !== editingId && !c.parentId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label htmlFor="cat-desc" className="block text-xs font-semibold">
              Description (optional)
            </label>
            <input
              id="cat-desc"
              placeholder="Short collection note for admins and storefront navigation"
              {...register('description')}
              className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cat-sort" className="block text-xs font-semibold">
                Sort Order
              </label>
              <input
                id="cat-sort"
                type="number"
                min={0}
                {...register('sortOrder')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
              {errors.sortOrder && (
                <p className="mt-1 text-xs text-status-error">{errors.sortOrder.message}</p>
              )}
            </div>
            <div className="flex items-end">
              <Button type="submit" className="w-full" isLoading={saveMutation.isPending}>
                {editingId ? 'Update' : 'Save Category'}
              </Button>
            </div>
          </div>
        </div>
      </form>

      <AdminStateBox
        isLoading={categoriesQuery.isLoading}
        error={categoriesQuery.error instanceof Error ? categoriesQuery.error : null}
        isEmpty={orderedCategories.length === 0}
        emptyTitle="No categories found"
      >
        <div className="overflow-x-auto rounded-card border border-line-subtle bg-surface-pearl shadow-soft">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line-subtle bg-surface-sand/60 text-xs uppercase text-ink-secondary">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Parent</th>
                <th className="px-4 py-3">Slug</th>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-subtle">
              {orderedCategories.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3">
                    <span className={c.parentId ? 'pl-4 text-ink-primary' : 'font-semibold'}>
                      {c.parentId ? `↳ ${c.name}` : c.name}
                    </span>
                    {c.description && (
                      <p className={`text-xs text-ink-secondary ${c.parentId ? 'pl-4' : ''}`}>
                        {c.description}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-secondary">
                    {c.parentId ? (nameById.get(c.parentId) ?? 'Parent') : 'Top Level'}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{c.slug}</td>
                  <td className="px-4 py-3 text-xs text-ink-secondary">{c.sortOrder}</td>
                  <td className="px-4 py-3">
                    <AdminBadge tone={c.isActive ? 'success' : 'neutral'}>
                      {c.isActive ? 'Active' : 'Hidden'}
                    </AdminBadge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-3">
                      <button
                        type="button"
                        onClick={() => startEdit(c)}
                        className="text-xs font-semibold text-ink-primary hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleMutation.mutate({ id: c.id, isActive: !c.isActive })}
                        className="text-xs font-semibold text-brand-burgundy hover:underline"
                      >
                        {c.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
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
