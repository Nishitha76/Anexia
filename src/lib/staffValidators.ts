import { z } from 'zod';

export const staffLoginSchema = z.object({
  email: z.string().email('Enter a valid staff email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export const staffOwnProfileSchema = z.object({
  displayName: z.string().trim().min(2, 'Display name must be at least 2 characters').max(80),
  phone: z.string().trim().max(24).default(''),
});

export const staffShipmentUpdateSchema = z.object({
  status: z.enum(['pending', 'label_created', 'dispatched', 'in_transit', 'delivered']),
  carrierName: z.string().trim().min(2, 'Carrier name is required').max(80),
  trackingNumber: z.string().trim().min(2, 'Tracking number is required').max(80),
  trackingUrl: z
    .string()
    .trim()
    .refine(
      (v) => v === '' || /^https?:\/\//i.test(v),
      'Tracking URL must start with http:// or https://',
    )
    .default(''),
  location: z.string().trim().max(120).default(''),
  notes: z.string().trim().max(240).default(''),
});

export const staffInventoryAdjustSchema = z.object({
  variantId: z.string().min(1, 'Select a product variant'),
  locationId: z.string().min(1, 'Select a warehouse location'),
  quantityDelta: z.coerce
    .number()
    .int('Whole number required')
    .refine((v) => v !== 0, 'Adjustment delta cannot be zero'),
  movementType: z.enum(['receipt', 'adjustment', 'damaged_writeoff', 'return_restock']),
  notes: z.string().trim().max(240).default(''),
});

export const staffTaskCreateSchema = z.object({
  title: z.string().trim().min(3, 'Task title must be at least 3 characters').max(140),
  description: z.string().trim().max(500).default(''),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
  assignedTo: z.string().optional().default(''),
  entityType: z.string().trim().max(40).default(''),
  entityId: z.string().trim().max(80).default(''),
  dueAt: z.string().optional().default(''),
});

export const staffInviteSchema = z
  .object({
    authMode: z.enum(['invite', 'password']).default('invite'),
    email: z.string().trim().email('Valid work email is required'),
    password: z.string().optional().default(''),
    displayName: z.string().trim().min(2, 'Full name is required').max(80),
    department: z.string().trim().max(60).default('Operations'),
    jobTitle: z.string().trim().max(80).default('Staff Operator'),
    phone: z.string().trim().max(24).default(''),
    employeeCode: z.string().trim().max(30).default(''),
    primaryRoleId: z.string().min(1, 'Select a starter staff role'),
    accountStatus: z.enum(['invited', 'active', 'suspended']).default('invited'),
  })
  .superRefine((data, ctx) => {
    if (data.authMode === 'password' && (data.password ?? '').length < 8) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['password'],
        message: 'Initial staff password must be at least 8 characters',
      });
    }
  });

export const staffLinkUuidSchema = z.object({
  targetUserId: z
    .string()
    .trim()
    .regex(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      'Enter a valid Auth User UUID',
    ),
  email: z.string().trim().email('Valid work email is required'),
  displayName: z.string().trim().min(2, 'Display name is required').max(80),
  department: z.string().trim().max(60).default('Operations'),
  jobTitle: z.string().trim().max(80).default('Staff Operator'),
  phone: z.string().trim().max(24).default(''),
  employeeCode: z.string().trim().max(30).default(''),
  primaryRoleId: z.string().optional().default(''),
  accountStatus: z.enum(['invited', 'active', 'suspended', 'deactivated']).default('active'),
  statusReason: z.string().trim().max(200).default(''),
});

export const staffProfileEditSchema = z.object({
  displayName: z.string().trim().min(2, 'Display name is required').max(80),
  department: z.string().trim().max(60).default(''),
  jobTitle: z.string().trim().max(80).default(''),
  phone: z.string().trim().max(24).default(''),
  employeeCode: z.string().trim().max(30).default(''),
  statusReason: z.string().trim().max(200).default(''),
});
