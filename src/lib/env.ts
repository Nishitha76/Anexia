import { z } from 'zod';

const envSchema = z.object({
  VITE_SUPABASE_URL: z.union([z.string().url(), z.literal('')]).default(''),
  VITE_SUPABASE_PUBLISHABLE_KEY: z.string().default(''),
  VITE_SUPABASE_ANON_KEY: z.string().default(''),
  VITE_APP_NAME: z.string().min(1).default('ANEXIA'),
  VITE_APP_ENV: z.enum(['development', 'staging', 'production']).default('development'),
  VITE_APP_URL: z.union([z.string().url(), z.literal('')]).default(''),
  VITE_RAZORPAY_KEY_ID: z.string().default(''),
});

export type AppEnv = z.infer<typeof envSchema>;

/**
 * Parses public browser environment variables safely.
 * Supports both VITE_SUPABASE_PUBLISHABLE_KEY and legacy VITE_SUPABASE_ANON_KEY.
 * Never place service_role, Razorpay secret, or courier credentials in VITE_* variables.
 */
export function parsePublicEnv(raw: Record<string, unknown>): AppEnv {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      VITE_SUPABASE_URL: '',
      VITE_SUPABASE_PUBLISHABLE_KEY: '',
      VITE_SUPABASE_ANON_KEY: '',
      VITE_APP_NAME: 'ANEXIA',
      VITE_APP_ENV: 'development',
      VITE_APP_URL: '',
      VITE_RAZORPAY_KEY_ID: '',
    };
  }
  return parsed.data;
}

export const env = parsePublicEnv(import.meta.env);

export const supabasePublicKey = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(env.VITE_SUPABASE_URL && supabasePublicKey);
