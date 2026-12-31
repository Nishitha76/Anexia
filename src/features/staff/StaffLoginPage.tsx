import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { LockKeyhole, ShieldAlert } from 'lucide-react';
import { BrandWordmark } from '@/components/BrandWordmark';
import { Button } from '@/components/Button';
import { isSupabaseConfigured } from '@/lib/env';
import { staffLoginSchema } from '@/lib/staffValidators';
import { useStaffAuth } from './staffAuthContextValue';

type StaffLoginValues = z.infer<typeof staffLoginSchema>;

export function StaffLoginPage() {
  const { session, signIn, signOut } = useStaffAuth();
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<StaffLoginValues>({
    resolver: zodResolver(staffLoginSchema),
  });

  const onSubmit = async (values: StaffLoginValues) => {
    setAuthError(null);
    setSubmitting(true);
    try {
      await signIn(values.email, values.password);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  const blockedBanner =
    session && !session.authorized
      ? session.reason === 'migration_pending'
        ? 'Phase 3 SQL migration (202612040002_phase3_staff_system.sql) has not been executed in your hosted Supabase project yet.'
        : `Access blocked: your staff account status is "${session.accountStatus}". Contact the ANEXIA Owner Administrator.`
      : null;

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-ivory px-5 py-12">
      <div className="w-full max-w-md rounded-card border border-brand-champagne/40 bg-surface-pearl p-8 shadow-card">
        <div className="flex flex-col items-center text-center">
          <BrandWordmark tone="dark" />
          <p className="mt-2 text-xs font-semibold uppercase tracking-[0.18em] text-brand-burgundy-soft">
            Staff & Operations Workspace
          </p>
          <p className="mt-2 text-sm text-ink-secondary">
            Role-restricted portal for ANEXIA order, inventory, support, and dispatch teams.
          </p>
        </div>

        {!isSupabaseConfigured && (
          <div className="mt-5 rounded-btn border border-status-warning/40 bg-[#FBF4E6] p-3.5 text-xs text-ink-primary">
            Supabase environment variables are not configured in <code>.env</code>.
          </div>
        )}

        {blockedBanner && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2 rounded-btn border border-status-error/30 bg-[#FBEBEC] p-3.5 text-xs text-status-error"
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="space-y-1.5">
              <p>{blockedBanner}</p>
              <button
                type="button"
                onClick={() => void signOut()}
                className="font-semibold underline hover:text-brand-burgundy"
              >
                Sign out blocked session
              </button>
            </div>
          </div>
        )}

        {authError && (
          <div
            role="alert"
            className="mt-5 rounded-btn border border-status-error/30 bg-[#FBEBEC] p-3 text-xs text-status-error"
          >
            {authError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
          <div>
            <label htmlFor="staff-email" className="block text-xs font-semibold text-ink-primary">
              Staff Work Email
            </label>
            <input
              id="staff-email"
              type="email"
              autoComplete="email"
              {...register('email')}
              className="mt-1 h-11 w-full rounded-btn border border-line-strong bg-surface-ivory px-3.5 text-sm text-ink-primary focus:border-brand-burgundy focus:outline-none"
              placeholder="ops@anexia.in"
            />
            {errors.email && (
              <p className="mt-1 text-xs text-status-error">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="staff-password"
              className="block text-xs font-semibold text-ink-primary"
            >
              Password
            </label>
            <input
              id="staff-password"
              type="password"
              autoComplete="current-password"
              {...register('password')}
              className="mt-1 h-11 w-full rounded-btn border border-line-strong bg-surface-ivory px-3.5 text-sm text-ink-primary focus:border-brand-burgundy focus:outline-none"
              placeholder="••••••••"
            />
            {errors.password && (
              <p className="mt-1 text-xs text-status-error">{errors.password.message}</p>
            )}
          </div>

          <Button type="submit" disabled={submitting || !isSupabaseConfigured} className="w-full">
            <LockKeyhole className="mr-2 h-4 w-4" aria-hidden="true" />
            {submitting ? 'Verifying Staff Access...' : 'Sign In to Staff Workspace'}
          </Button>
        </form>

        <div className="mt-6 flex items-center justify-between border-t border-line-subtle pt-4 text-xs text-ink-secondary">
          <Link to="/" className="hover:text-brand-burgundy">
            Return to Storefront
          </Link>
          <Link to="/admin" className="hover:text-brand-burgundy">
            Admin Portal
          </Link>
        </div>
      </div>
    </div>
  );
}
