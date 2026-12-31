import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@/components/Button';
import { formatMoney, slugify } from '@/lib/adminRules';
import { productSchema, productVariantSchema } from '@/lib/adminValidators';
import {
  addProductImageRecord,
  createProductVariant,
  createProductWithDefaultVariant,
  deleteProductImageRecord,
  getPublicStorageUrl,
  listBrands,
  listCategories,
  listProducts,
  listTaxData,
  toggleProductVariantActive,
  updateProduct,
  updateProductStatus,
  uploadAdminMedia,
} from '@/services/adminService';
import type { ProductRecord, ProductStatus } from '@/types/admin';
import { useAdminAuth } from '../adminAuthContextValue';
import {
  AdminBadge,
  AdminPageHeader,
  AdminStateBox,
  ConfirmActionModal,
  PaginationBar,
} from '../components/AdminUi';

type ProductFormValues = z.output<typeof productSchema>;
type VariantFormValues = z.output<typeof productVariantSchema>;

const PAGE_SIZE = 8;

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1 text-xs text-status-error">{message}</p>;
}

function AddVariantForm({
  productId,
  actorEmail,
  onSuccess,
  onError,
  onCancel,
}: {
  productId: string;
  actorEmail: string;
  onSuccess: () => void;
  onError: (msg: string) => void;
  onCancel: () => void;
}) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(productVariantSchema),
    defaultValues: {
      sku: '',
      label: '',
      sizeOrVolume: '',
      shadeOrFinish: '',
      basePrice: 0,
      weightGrams: 0,
      isActive: true,
    },
  });

  const variantMutation = useMutation({
    mutationFn: (v: VariantFormValues) =>
      createProductVariant(
        productId,
        {
          sku: v.sku,
          label: v.label,
          sizeOrVolume: v.sizeOrVolume,
          shadeOrFinish: v.shadeOrFinish,
          basePrice: v.basePrice,
          mrp: typeof v.mrp === 'number' ? v.mrp : undefined,
          weightGrams: v.weightGrams,
          isActive: v.isActive,
        },
        actorEmail,
      ),
    onSuccess: () => {
      reset();
      onSuccess();
    },
    onError: (err) => onError(err instanceof Error ? err.message : 'Unable to add variant'),
  });

  return (
    <form
      onSubmit={handleSubmit((v) => variantMutation.mutate(v))}
      className="mt-4 rounded-btn border border-line-subtle bg-surface-ivory p-4"
      noValidate
    >
      <div className="mb-3 flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand-burgundy">
          Add Variant
        </p>
        <button
          type="button"
          onClick={onCancel}
          className="text-xs text-ink-secondary hover:underline"
        >
          Close
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor={`var-sku-${productId}`} className="block text-xs font-semibold">
            SKU *
          </label>
          <input
            id={`var-sku-${productId}`}
            placeholder="e.g. ALR-SRM-50ML"
            {...register('sku')}
            className="mt-1 h-9 w-full rounded-btn border border-line-strong bg-surface-pearl px-2.5 text-xs"
          />
          <FieldError message={errors.sku?.message} />
        </div>
        <div>
          <label htmlFor={`var-label-${productId}`} className="block text-xs font-semibold">
            Variant Label *
          </label>
          <input
            id={`var-label-${productId}`}
            placeholder="e.g. 50 ml"
            {...register('label')}
            className="mt-1 h-9 w-full rounded-btn border border-line-strong bg-surface-pearl px-2.5 text-xs"
          />
          <FieldError message={errors.label?.message} />
        </div>
        <div>
          <label htmlFor={`var-size-${productId}`} className="block text-xs font-semibold">
            Size / Shade (optional)
          </label>
          <input
            id={`var-size-${productId}`}
            placeholder="e.g. 50 ml / Rose"
            {...register('sizeOrVolume')}
            className="mt-1 h-9 w-full rounded-btn border border-line-strong bg-surface-pearl px-2.5 text-xs"
          />
        </div>
        <div>
          <label htmlFor={`var-price-${productId}`} className="block text-xs font-semibold">
            Base Price (INR) *
          </label>
          <input
            id={`var-price-${productId}`}
            type="number"
            step="0.01"
            {...register('basePrice')}
            className="mt-1 h-9 w-full rounded-btn border border-line-strong bg-surface-pearl px-2.5 text-xs"
          />
          <FieldError message={errors.basePrice?.message} />
        </div>
        <div>
          <label htmlFor={`var-mrp-${productId}`} className="block text-xs font-semibold">
            MRP (INR, optional)
          </label>
          <input
            id={`var-mrp-${productId}`}
            type="number"
            step="0.01"
            {...register('mrp')}
            className="mt-1 h-9 w-full rounded-btn border border-line-strong bg-surface-pearl px-2.5 text-xs"
          />
          <FieldError message={errors.mrp?.message} />
        </div>
        <div className="flex items-end">
          <Button
            type="submit"
            className="min-h-[36px] w-full px-3 text-xs"
            isLoading={variantMutation.isPending}
          >
            Save Variant
          </Button>
        </div>
      </div>
    </form>
  );
}

export function AdminProductsPage() {
  const { user } = useAdminAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ProductStatus>('all');
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductRecord | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [variantFormProductId, setVariantFormProductId] = useState<string | null>(null);
  const [archiveTargetId, setArchiveTargetId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const productsQuery = useQuery({ queryKey: ['admin', 'products'], queryFn: listProducts });
  const brandsQuery = useQuery({ queryKey: ['admin', 'brands'], queryFn: listBrands });
  const categoriesQuery = useQuery({ queryKey: ['admin', 'categories'], queryFn: listCategories });
  const taxQuery = useQuery({ queryKey: ['admin', 'tax'], queryFn: listTaxData });

  const defaultBrandId = useMemo(() => {
    const brands = brandsQuery.data ?? [];
    return (brands.find((b) => b.isStoreBrand) ?? brands[0])?.id ?? '';
  }, [brandsQuery.data]);

  const categoryOptions = useMemo(() => {
    const cats = categoriesQuery.data ?? [];
    const parentById = new Map(cats.map((c) => [c.id, c.name]));
    return cats.map((c) => ({
      id: c.id,
      label: c.parentId ? `${parentById.get(c.parentId) ?? 'Category'} → ${c.name}` : c.name,
    }));
  }, [categoriesQuery.data]);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    getValues,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(productSchema),
    defaultValues: {
      name: '',
      slug: '',
      brandId: defaultBrandId,
      categoryId: '',
      taxProfileId: '',
      status: 'draft' as ProductStatus,
      shortDescription: '',
      description: '',
      ingredientsFull: '',
      directionsForUse: '',
      intendedUse: '',
      skinTypeNotes: '',
      warnings: '',
      storageInstructions: '',
      isFeatured: false,
      defaultSku: '',
      defaultVariantLabel: '',
      defaultBasePrice: 0,
      defaultWeightGrams: 0,
    },
  });

  useEffect(() => {
    if (!editingProduct && defaultBrandId && !getValues('brandId')) {
      setValue('brandId', defaultBrandId);
    }
  }, [defaultBrandId, editingProduct, getValues, setValue]);

  const resetProductForm = () => {
    setEditingProduct(null);
    setSlugTouched(false);
    reset({
      name: '',
      slug: '',
      brandId: defaultBrandId,
      categoryId: '',
      taxProfileId: '',
      status: 'draft',
      shortDescription: '',
      description: '',
      ingredientsFull: '',
      directionsForUse: '',
      intendedUse: '',
      skinTypeNotes: '',
      warnings: '',
      storageInstructions: '',
      isFeatured: false,
      defaultSku: '',
      defaultVariantLabel: '',
      defaultBasePrice: 0,
      defaultWeightGrams: 0,
    });
  };

  const openCreateForm = () => {
    setActionError(null);
    resetProductForm();
    setShowForm(true);
  };

  const startEditProduct = (p: ProductRecord) => {
    setActionError(null);
    setEditingProduct(p);
    setSlugTouched(true);
    setShowForm(true);
    reset({
      name: p.name,
      slug: p.slug,
      brandId: p.brandId,
      categoryId: p.categoryId,
      taxProfileId: p.taxProfileId ?? '',
      status: p.status,
      shortDescription: p.shortDescription,
      description: p.description,
      ingredientsFull: p.ingredientsFull,
      directionsForUse: p.directionsForUse,
      intendedUse: p.intendedUse,
      skinTypeNotes: p.skinTypeNotes,
      warnings: p.warnings,
      storageInstructions: p.storageInstructions,
      isFeatured: p.isFeatured,
      defaultSku: p.variants[0]?.sku ?? 'SKU-EDIT',
      defaultVariantLabel: p.variants[0]?.label ?? 'Default',
      defaultBasePrice: p.variants[0]?.basePrice ?? 0,
      defaultWeightGrams: p.variants[0]?.weightGrams ?? 0,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (productsQuery.data ?? []).filter((p) => {
      const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.variants.some((v) => v.sku.toLowerCase().includes(q));
      return matchesStatus && matchesSearch;
    });
  }, [productsQuery.data, search, statusFilter]);

  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const saveMutation = useMutation({
    mutationFn: async (v: ProductFormValues): Promise<void> => {
      if (editingProduct) {
        await updateProduct(
          editingProduct.id,
          {
            name: v.name,
            slug: v.slug,
            brandId: v.brandId,
            categoryId: v.categoryId,
            taxProfileId: v.taxProfileId || undefined,
            status: v.status,
            shortDescription: v.shortDescription,
            description: v.description,
            ingredientsFull: v.ingredientsFull,
            directionsForUse: v.directionsForUse,
            intendedUse: v.intendedUse,
            skinTypeNotes: v.skinTypeNotes,
            warnings: v.warnings,
            storageInstructions: v.storageInstructions,
            isFeatured: v.isFeatured,
          },
          user?.email ?? 'admin',
        );
        return;
      }
      await createProductWithDefaultVariant(
        {
          name: v.name,
          slug: v.slug,
          brandId: v.brandId,
          categoryId: v.categoryId,
          taxProfileId: v.taxProfileId || undefined,
          status: v.status,
          shortDescription: v.shortDescription,
          description: v.description,
          ingredientsFull: v.ingredientsFull,
          directionsForUse: v.directionsForUse,
          intendedUse: v.intendedUse,
          skinTypeNotes: v.skinTypeNotes,
          warnings: v.warnings,
          storageInstructions: v.storageInstructions,
          isFeatured: v.isFeatured,
          defaultSku: v.defaultSku,
          defaultVariantLabel: v.defaultVariantLabel,
          defaultBasePrice: v.defaultBasePrice,
          defaultMrp: typeof v.defaultMrp === 'number' ? v.defaultMrp : undefined,
          defaultWeightGrams: v.defaultWeightGrams,
        },
        user?.email ?? 'admin',
      );
    },
    onSuccess: () => {
      setActionError(null);
      resetProductForm();
      setShowForm(false);
      queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (err) => setActionError(err instanceof Error ? err.message : 'Save failed'),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: ProductStatus }) =>
      updateProductStatus(id, status, user?.email ?? 'admin'),
    onSuccess: () => {
      setActionError(null);
      setArchiveTargetId(null);
      queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (err) => setActionError(err instanceof Error ? err.message : 'Status update failed'),
  });

  const variantToggleMutation = useMutation({
    mutationFn: ({ variantId, isActive }: { variantId: string; isActive: boolean }) =>
      toggleProductVariantActive(variantId, isActive, user?.email ?? 'admin'),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (err) => setActionError(err instanceof Error ? err.message : 'Variant update failed'),
  });

  const handleImageUpload = async (
    productId: string,
    currentCount: number,
    e: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setActionError(null);
    try {
      const storagePath = await uploadAdminMedia({
        bucket: 'product-media',
        folder: `products/${productId}`,
        file,
      });
      await addProductImageRecord(
        {
          productId,
          storagePath,
          altText: file.name,
          isPrimary: currentCount === 0,
          sortOrder: currentCount,
        },
        user?.email ?? 'admin',
      );
      queryClient.invalidateQueries({ queryKey: ['admin', 'products'] });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Image upload failed');
    }
  };

  return (
    <div>
      <AdminPageHeader
        title="Products & Variants"
        description="Manage catalogue items, default and additional variants, pricing/MRP, Storage media, and archive status."
        actions={
          <Button
            onClick={() => {
              if (showForm) {
                resetProductForm();
                setShowForm(false);
              } else {
                openCreateForm();
              }
            }}
          >
            {showForm ? 'Close Form' : 'Create Product'}
          </Button>
        }
      />

      {actionError && (
        <div
          role="alert"
          className="mb-4 rounded-btn border border-status-error/30 bg-[#FBEBEC] p-3 text-xs text-status-error"
        >
          {actionError}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit((v) => saveMutation.mutate(v as ProductFormValues))}
          className="mb-8 rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft"
          noValidate
        >
          <h2 className="font-display text-2xl text-ink-primary">
            {editingProduct
              ? `Edit Product — ${editingProduct.name}`
              : 'New Product & Default Variant'}
          </h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="p-name" className="block text-xs font-semibold">
                Product Name *
              </label>
              <input
                id="p-name"
                placeholder="e.g. Niacinamide Barrier Glow Serum"
                {...register('name', {
                  onChange: (e) => {
                    if (!slugTouched && !editingProduct) {
                      setValue('slug', slugify(e.target.value), { shouldValidate: true });
                    }
                  },
                })}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
              <FieldError message={errors.name?.message} />
            </div>
            <div>
              <label htmlFor="p-slug" className="block text-xs font-semibold">
                Slug *
              </label>
              <input
                id="p-slug"
                placeholder="e.g. niacinamide-barrier-glow-serum"
                {...register('slug', {
                  onChange: () => setSlugTouched(true),
                })}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
              <FieldError message={errors.slug?.message} />
            </div>
            <div>
              <label htmlFor="p-brand" className="block text-xs font-semibold">
                Brand *
              </label>
              <select
                id="p-brand"
                {...register('brandId')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              >
                <option value="">Select brand</option>
                {(brandsQuery.data ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <FieldError message={errors.brandId?.message} />
            </div>
            <div>
              <label htmlFor="p-cat" className="block text-xs font-semibold">
                Category *
              </label>
              <select
                id="p-cat"
                {...register('categoryId')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              >
                <option value="">Select category</option>
                {categoryOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <FieldError message={errors.categoryId?.message} />
            </div>
            <div>
              <label htmlFor="p-tax" className="block text-xs font-semibold">
                Tax Profile (optional)
              </label>
              <select
                id="p-tax"
                {...register('taxProfileId')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              >
                <option value="">None assigned</option>
                {(taxQuery.data?.profiles ?? []).map((tp) => (
                  <option key={tp.id} value={tp.id}>
                    {tp.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="p-status" className="block text-xs font-semibold">
                Status
              </label>
              <select
                id="p-status"
                {...register('status')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              >
                <option value="draft">Draft</option>
                <option value="active">Active</option>
                {editingProduct && <option value="archived">Archived</option>}
              </select>
            </div>
            <div className="md:col-span-2">
              <label htmlFor="p-short" className="block text-xs font-semibold">
                Short Description (min 5 characters) *
              </label>
              <input
                id="p-short"
                {...register('shortDescription')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
              <FieldError message={errors.shortDescription?.message} />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="p-desc" className="block text-xs font-semibold">
                Full Description (min 10 characters) *
              </label>
              <textarea
                id="p-desc"
                rows={2}
                {...register('description')}
                className="mt-1 w-full rounded-btn border border-line-strong bg-surface-ivory p-3 text-sm"
              />
              <FieldError message={errors.description?.message} />
            </div>

            {!editingProduct && (
              <>
                <div>
                  <label htmlFor="p-sku" className="block text-xs font-semibold">
                    Default SKU *
                  </label>
                  <input
                    id="p-sku"
                    placeholder="e.g. ALR-NBG-30ML"
                    {...register('defaultSku')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                  <FieldError message={errors.defaultSku?.message} />
                </div>
                <div>
                  <label htmlFor="p-var" className="block text-xs font-semibold">
                    Variant Label (e.g. 30 ml) *
                  </label>
                  <input
                    id="p-var"
                    placeholder="e.g. 30 ml"
                    {...register('defaultVariantLabel')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                  <FieldError message={errors.defaultVariantLabel?.message} />
                </div>
                <div>
                  <label htmlFor="p-price" className="block text-xs font-semibold">
                    Base Price (INR) *
                  </label>
                  <input
                    id="p-price"
                    type="number"
                    step="0.01"
                    {...register('defaultBasePrice')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                  <FieldError message={errors.defaultBasePrice?.message} />
                </div>
                <div>
                  <label htmlFor="p-mrp" className="block text-xs font-semibold">
                    MRP (INR, optional)
                  </label>
                  <input
                    id="p-mrp"
                    type="number"
                    step="0.01"
                    {...register('defaultMrp')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                  <FieldError message={errors.defaultMrp?.message} />
                </div>
                <div>
                  <label htmlFor="p-weight" className="block text-xs font-semibold">
                    Weight (grams)
                  </label>
                  <input
                    id="p-weight"
                    type="number"
                    min={0}
                    {...register('defaultWeightGrams')}
                    className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                  />
                  <FieldError message={errors.defaultWeightGrams?.message} />
                </div>
              </>
            )}

            <div>
              <label htmlFor="p-skin" className="block text-xs font-semibold">
                Skin Type / Suitability Notes
              </label>
              <input
                id="p-skin"
                placeholder="e.g. All skin types, sensitive-safe"
                {...register('skinTypeNotes')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="p-ing" className="block text-xs font-semibold">
                Ingredients
              </label>
              <input
                id="p-ing"
                {...register('ingredientsFull')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="p-dir" className="block text-xs font-semibold">
                Directions for Use
              </label>
              <input
                id="p-dir"
                {...register('directionsForUse')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="p-warn" className="block text-xs font-semibold">
                Warnings
              </label>
              <input
                id="p-warn"
                {...register('warnings')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="p-use" className="block text-xs font-semibold">
                Intended Use
              </label>
              <input
                id="p-use"
                {...register('intendedUse')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="p-storage" className="block text-xs font-semibold">
                Storage Instructions
              </label>
              <input
                id="p-storage"
                {...register('storageInstructions')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
            </div>
            <div className="flex items-center gap-2 md:col-span-2">
              <input
                id="p-featured"
                type="checkbox"
                {...register('isFeatured')}
                className="h-4 w-4 rounded border-line-strong text-brand-burgundy"
              />
              <label htmlFor="p-featured" className="text-xs font-semibold text-ink-primary">
                Feature this product on storefront highlights
              </label>
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-3">
            <Button
              variant="secondary"
              onClick={() => {
                resetProductForm();
                setShowForm(false);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" isLoading={saveMutation.isPending}>
              {editingProduct ? 'Update Product' : 'Save Product'}
            </Button>
          </div>
        </form>
      )}

      <div className="mb-4 flex flex-wrap gap-3">
        <input
          type="search"
          aria-label="Search products"
          placeholder="Search name, slug, or SKU..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="h-10 min-w-[220px] flex-1 rounded-btn border border-line-strong bg-surface-pearl px-3 text-sm"
        />
        <select
          aria-label="Filter by product status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'all' | ProductStatus);
            setPage(1);
          }}
          className="h-10 rounded-btn border border-line-strong bg-surface-pearl px-3 text-sm"
        >
          <option value="all">All Statuses</option>
          <option value="draft">Draft</option>
          <option value="active">Active</option>
          <option value="archived">Archived</option>
        </select>
      </div>

      <AdminStateBox
        isLoading={productsQuery.isLoading}
        error={productsQuery.error instanceof Error ? productsQuery.error : null}
        isEmpty={paged.length === 0}
        emptyTitle="No products found"
        emptyDescription="Create your first ANEXIA SKU or adjust filters."
      >
        <div className="space-y-4">
          {paged.map((p) => (
            <div
              key={p.id}
              className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold text-ink-primary">{p.name}</h2>
                    <AdminBadge
                      tone={
                        p.status === 'active'
                          ? 'success'
                          : p.status === 'archived'
                            ? 'neutral'
                            : 'warning'
                      }
                    >
                      {p.status}
                    </AdminBadge>
                    {p.isFeatured && <AdminBadge tone="burgundy">Featured</AdminBadge>}
                  </div>
                  <p className="text-xs text-ink-secondary">
                    {p.brandName} · {p.categoryName} · {p.slug}
                  </p>
                  {p.shortDescription && (
                    <p className="mt-1 text-xs text-ink-primary">{p.shortDescription}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    className="min-h-[36px] px-3 text-xs"
                    onClick={() => startEditProduct(p)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="secondary"
                    className="min-h-[36px] px-3 text-xs"
                    onClick={() => setVariantFormProductId((curr) => (curr === p.id ? null : p.id))}
                  >
                    + Add Variant
                  </Button>
                  <label className="cursor-pointer rounded-btn border border-line-strong px-3 py-1.5 text-xs font-semibold hover:bg-surface-sand">
                    Upload Image
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      className="sr-only"
                      onChange={(e) => handleImageUpload(p.id, p.images.length, e)}
                    />
                  </label>
                  {p.status !== 'active' && (
                    <Button
                      variant="secondary"
                      className="min-h-[36px] px-3 text-xs"
                      onClick={() => statusMutation.mutate({ id: p.id, status: 'active' })}
                    >
                      {p.status === 'archived' ? 'Restore' : 'Activate'}
                    </Button>
                  )}
                  {p.status !== 'archived' && (
                    <Button
                      variant="secondary"
                      className="min-h-[36px] px-3 text-xs"
                      onClick={() => setArchiveTargetId(p.id)}
                    >
                      Archive
                    </Button>
                  )}
                </div>
              </div>

              {p.variants.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {p.variants.map((v) => (
                    <div
                      key={v.id}
                      className="flex items-center gap-2 rounded-btn border border-line-subtle bg-surface-ivory px-3 py-1.5 text-xs"
                    >
                      <code>{v.sku}</code>
                      <span>· {v.label}</span>
                      <strong>{formatMoney(v.basePrice, v.currency)}</strong>
                      {v.mrp !== null && (
                        <span className="text-ink-secondary">
                          (MRP {formatMoney(v.mrp, v.currency)})
                        </span>
                      )}
                      {v.isDefault && <AdminBadge tone="neutral">Default</AdminBadge>}
                      <button
                        type="button"
                        onClick={() =>
                          variantToggleMutation.mutate({ variantId: v.id, isActive: !v.isActive })
                        }
                        className="font-semibold text-brand-burgundy hover:underline"
                      >
                        {v.isActive ? 'Disable' : 'Enable'}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {variantFormProductId === p.id && (
                <AddVariantForm
                  productId={p.id}
                  actorEmail={user?.email ?? 'admin'}
                  onSuccess={() => {
                    setActionError(null);
                    setVariantFormProductId(null);
                    queryClient.invalidateQueries({ queryKey: ['admin'] });
                  }}
                  onError={setActionError}
                  onCancel={() => setVariantFormProductId(null)}
                />
              )}

              {p.images.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-3">
                  {p.images.map((img) => (
                    <div
                      key={img.id}
                      className="flex items-center gap-2 rounded-btn border border-line-subtle bg-surface-ivory p-2 text-xs"
                    >
                      <img
                        src={getPublicStorageUrl(img.storageBucket, img.storagePath)}
                        alt={img.altText || p.name}
                        className="h-10 w-10 rounded object-cover"
                      />
                      <span>{img.isPrimary ? 'Primary' : `#${img.sortOrder + 1}`}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          setActionError(null);
                          try {
                            await deleteProductImageRecord(img, user?.email ?? 'admin');
                            queryClient.invalidateQueries({ queryKey: ['admin', 'products'] });
                          } catch (err) {
                            setActionError(
                              err instanceof Error ? err.message : 'Unable to remove image',
                            );
                          }
                        }}
                        className="text-status-error hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
        <PaginationBar
          page={page}
          totalItems={filtered.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </AdminStateBox>

      <ConfirmActionModal
        open={Boolean(archiveTargetId)}
        title="Archive product?"
        message="Archiving preserves historical order/invoice references while hiding the product from active sales."
        confirmLabel="Archive product"
        isPending={statusMutation.isPending}
        onCancel={() => setArchiveTargetId(null)}
        onConfirm={() => {
          if (archiveTargetId) statusMutation.mutate({ id: archiveTargetId, status: 'archived' });
        }}
      />
    </div>
  );
}
