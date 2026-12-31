import { z } from 'zod';

const emptyToUndefined = (val: unknown) =>
  val === '' || val === null || val === undefined ? undefined : val;

const optionalNonNegativeNumber = () =>
  z.preprocess(
    emptyToUndefined,
    z.coerce.number().nonnegative('Value cannot be negative').optional(),
  );

const optionalPositiveNumber = () =>
  z.preprocess(
    emptyToUndefined,
    z.coerce.number().positive('Value must be greater than 0').optional(),
  );

const optionalPositiveInt = () =>
  z.preprocess(
    emptyToUndefined,
    z.coerce
      .number()
      .int('Whole number required')
      .positive('Value must be greater than 0')
      .optional(),
  );

export const adminLoginSchema = z.object({
  email: z.string().email('Enter a valid admin email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export const brandSchema = z.object({
  name: z.string().min(2, 'Brand name is required'),
  slug: z
    .string()
    .min(2)
    .regex(/^[a-z0-9-]+$/, 'Lowercase letters, numbers, and hyphens only'),
  description: z.string().default(''),
  isActive: z.boolean().default(true),
});

export const categorySchema = z.object({
  name: z.string().min(2, 'Category name is required'),
  slug: z
    .string()
    .min(2)
    .regex(/^[a-z0-9-]+$/, 'Lowercase letters, numbers, and hyphens only'),
  parentId: z.string().optional().default(''),
  description: z.string().default(''),
  sortOrder: z.coerce.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});

export const productSchema = z
  .object({
    name: z.string().min(2, 'Product name is required'),
    slug: z
      .string()
      .min(2, 'Slug is required')
      .regex(/^[a-z0-9-]+$/, 'Lowercase letters, numbers, and hyphens only'),
    brandId: z.string().min(1, 'Brand is required'),
    categoryId: z.string().min(1, 'Category is required'),
    taxProfileId: z.string().optional().default(''),
    status: z.enum(['draft', 'active', 'archived']).default('draft'),
    shortDescription: z.string().min(5, 'Short description must be at least 5 characters'),
    description: z.string().min(10, 'Description must be at least 10 characters'),
    ingredientsFull: z.string().default(''),
    directionsForUse: z.string().default(''),
    intendedUse: z.string().default(''),
    skinTypeNotes: z.string().default(''),
    warnings: z.string().default(''),
    storageInstructions: z.string().default(''),
    isFeatured: z.boolean().default(false),
    defaultSku: z.string().min(3, 'Default SKU must be at least 3 characters'),
    defaultVariantLabel: z.string().min(1, 'Default variant label is required'),
    defaultBasePrice: z.coerce.number().nonnegative('Base price cannot be negative'),
    defaultMrp: optionalNonNegativeNumber(),
    defaultWeightGrams: z.coerce.number().int().min(0, 'Weight cannot be negative').default(0),
  })
  .refine((data) => data.defaultMrp === undefined || data.defaultMrp >= data.defaultBasePrice, {
    path: ['defaultMrp'],
    message: 'MRP cannot be lower than Base Price',
  });

export const productVariantSchema = z
  .object({
    sku: z.string().min(3, 'SKU must be at least 3 characters'),
    label: z.string().min(1, 'Variant label is required'),
    sizeOrVolume: z.string().default(''),
    shadeOrFinish: z.string().default(''),
    basePrice: z.coerce.number().nonnegative('Base price cannot be negative'),
    mrp: optionalNonNegativeNumber(),
    weightGrams: z.coerce.number().int().min(0, 'Weight cannot be negative').default(0),
    isActive: z.boolean().default(true),
  })
  .refine((data) => data.mrp === undefined || data.mrp >= data.basePrice, {
    path: ['mrp'],
    message: 'MRP cannot be lower than Base Price',
  });

export const supplierSchema = z.object({
  businessName: z.string().min(2, 'Supplier business name is required'),
  contactName: z.string().default(''),
  phone: z.string().default(''),
  email: z.string().email('Valid email required').optional().or(z.literal('')),
  address: z.string().default(''),
  taxIdentifier: z.string().default(''),
  notes: z.string().default(''),
  isActive: z.boolean().default(true),
});

export const inventoryAdjustmentSchema = z.object({
  variantId: z.string().min(1, 'Select a variant'),
  locationId: z.string().min(1, 'Select a location'),
  quantityDelta: z.coerce
    .number()
    .int('Whole number required')
    .refine((n) => n !== 0, 'Adjustment delta cannot be zero'),
  movementType: z.enum([
    'opening',
    'receipt',
    'sale_allocation',
    'cancellation_restock',
    'return_restock',
    'adjustment',
    'damaged_writeoff',
  ]),
  supplierId: z.string().optional().default(''),
  unitCost: optionalNonNegativeNumber(),
  notes: z.string().max(240).default(''),
});

export const couponSchema = z.object({
  code: z
    .string()
    .min(3)
    .max(24)
    .transform((v) => v.trim().toUpperCase()),
  title: z.string().min(3, 'Coupon title is required'),
  description: z.string().default(''),
  discountType: z.enum(['fixed', 'percentage']),
  discountValue: z.coerce.number().positive('Discount value must be greater than 0'),
  minOrderAmount: z.coerce.number().min(0).default(0),
  maxDiscountAmount: optionalPositiveNumber(),
  usageLimit: optionalPositiveInt(),
  firstOrderOnly: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

export const taxProfileSchema = z.object({
  name: z.string().min(2, 'Tax profile name is required'),
  hsnSacCode: z.string().default(''),
  description: z.string().default(''),
});

export const taxRateSchema = z.object({
  taxProfileId: z.string().min(1, 'Tax profile is required'),
  taxComponentId: z.string().min(1, 'Tax component is required'),
  ratePercent: z.coerce.number().min(0).max(100, 'Rate must be 0–100%'),
  effectiveFrom: z.string().min(1, 'Effective start date is required'),
});

export const invoiceSettingsSchema = z.object({
  gstRegistrationStatus: z.enum([
    'pending_verification',
    'unregistered',
    'registered_regular',
    'registered_composition',
  ]),
  gstin: z.string().default(''),
  legalEntityName: z.string().default(''),
  registeredState: z.string().default(''),
  registeredAddress: z.string().default(''),
  taxPricingMode: z.enum(['exclusive', 'inclusive']).default('exclusive'),
  shippingTaxable: z.boolean().default(false),
  shippingGstRate: z.coerce.number().min(0).max(100).default(0),
  invoiceTrigger: z.enum(['payment_captured', 'order_confirmed']).default('payment_captured'),
  invoicePrefix: z.string().min(1),
  nextSequenceNumber: z.coerce.number().int().min(1),
  footerNote: z.string().default(''),
});

export const shippingRuleSchema = z.object({
  zoneName: z.string().min(2, 'Zone name is required'),
  ruleName: z.string().min(2, 'Rule name is required'),
  flatRate: z.coerce.number().min(0),
  freeShippingThreshold: optionalNonNegativeNumber(),
  handlingNote: z.string().default(''),
});

export const bannerSchema = z.object({
  slot: z.enum(['announcement', 'hero', 'editorial_story', 'ingredient_spotlight']),
  title: z.string().min(2, 'Title is required'),
  subtitle: z.string().default(''),
  ctaLabel: z.string().default(''),
  ctaUrl: z.string().default(''),
  imageStoragePath: z.string().default(''),
  imageAlt: z.string().default(''),
  sortOrder: z.coerce.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});

export const contentPostSchema = z.object({
  title: z.string().min(3, 'Title is required'),
  slug: z
    .string()
    .min(3)
    .regex(/^[a-z0-9-]+$/, 'Lowercase letters, numbers, and hyphens only'),
  categoryLabel: z.string().min(2).default('Journal'),
  excerpt: z.string().min(10),
  bodyMarkdown: z.string().min(20),
  status: z.enum(['draft', 'published', 'archived']).default('draft'),
});

export const storeSettingsSchema = z.object({
  storeName: z.string().min(2),
  legalBusinessName: z.string().min(2),
  businessAddressText: z.string().default(''),
  supportEmail: z.string().email().optional().or(z.literal('')),
  supportPhone: z.string().default(''),
  defaultCurrency: z.string().length(3).default('INR'),
  locale: z.string().min(2).default('en-IN'),
  timezone: z.string().min(2).default('Asia/Kolkata'),
  seoDefaultTitle: z.string().default(''),
  seoDefaultDescription: z.string().default(''),
  setupStatusNote: z.string().default(''),
});
