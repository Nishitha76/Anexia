import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env, isSupabaseConfigured, supabasePublicKey } from './env';

/**
 * Public browser Supabase client initialized strictly with the public project URL
 * and publishable/anon key. Returns null when environment variables are absent.
 */
export const supabase: SupabaseClient | null =
  isSupabaseConfigured && env.VITE_SUPABASE_URL && supabasePublicKey
    ? createClient(env.VITE_SUPABASE_URL, supabasePublicKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null;
