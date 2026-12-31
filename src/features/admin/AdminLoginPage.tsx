import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ShieldAlert } from 'lucide-react';
import { z } from 'zod';
import { BrandWordmark } from '@/components/BrandWordmark';
import { Button } from '@/components/Button';
import { adminLoginSchema } from '@/lib/adminValidators';
import { isSupabaseConfigured } from '@/lib/env';
import { useAdminAuth } from './adminAuthContextValue';

type LoginFormValues = z.output<typeof adminLoginSchema>;

export function AdminLoginPage() {
  const { signIn } = useAdminAuth();
  const [authError, setAuthError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(adminLoginSchema),
  });

  const onSubmit = async (values: LoginFormValues) => {
    setAuthError(null);
    try {
      await signIn(values.email, values.password);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in');
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-surface-ivory px-4 py-12">
      <div className="w-full max-w-md rounded-card border border-line-subtle bg-surface-pearl p-8 shadow-card">
        <div className="mb-4">
          <BrandWordmark />
        </div>
        <p className="text-xs font-medium uppercase tracking-wider text-ink-secondary">
          ANEXIA Admin Console
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold text-ink-primary">Admin Sign In</h1>
        <p className="mt-2 text-sm text-ink-secondary">
          Protected operations portal. Sign in with your Supabase Auth account linked to{' '}
          <code className="text-xs">admin_profiles</code>.
        </p>

        {!isSupabaseConfigured && (
          <div
            role="status"
            className="mt-5 rounded-card border border-status-warning/40 bg-[#F9EFE0] p-4 text-xs text-ink-primary"
          >
            <div className="flex items-start gap-2">
              <ShieldAlert
                className="mt-0.5 h-4 w-4 shrink-0 text-status-warning"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <p className="font-semibold">Supabase Setup Required</p>
                <p className="text-ink-secondary">
                  Configure <code>VITE_SUPABASE_URL</code> and{' '}
                  <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> in <code>.env</code>, execute{' '}
                  <code>database_setup.sql</code> in Supabase SQL Editor, and bootstrap your owner
                  user per <code>DATABASE_SETUP_GUIDE.md</code>.
                </p>
              </div>
            </div>
          </div>
        )}

        {authError && (
          <div
            role="alert"
            className="mt-4 rounded-btn border border-status-error/30 bg-[#FBEBEC] p-3 text-xs text-status-error"
          >
            {authError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="admin-email" className="block text-xs font-semibold text-ink-primary">
              Admin Email
            </label>
            <input
              id="admin-email"
              type="email"
              autoComplete="email"
              {...register('email')}
              className="mt-1.5 h-11 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm text-ink-primary"
            />
            {errors.email && (
              <p className="mt-1 text-xs text-status-error">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="block text-xs font-semibold text-ink-primary"
            >
              Password
            </label>
            <input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              {...register('password')}
              className="mt-1.5 h-11 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm text-ink-primary"
            />
            {errors.password && (
              <p className="mt-1 text-xs text-status-error">{errors.password.message}</p>
            )}
          </div>

          <Button
            type="submit"
            className="w-full"
            disabled={!isSupabaseConfigured}
            isLoading={isSubmitting}
          >
            Sign in to Admin
          </Button>
        </form>
      </div>
    </div>
  );
}
