import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { Button } from '@/components/Button';
import {
  customerLoginSchema,
  customerRegisterSchema,
  forgotPasswordSchema,
} from '@/lib/storefrontValidators';
import { sendCustomerPasswordReset } from '@/services/customerAccountService';
import { useCustomer } from '../context/customerContextValue';

type LoginValues = z.output<typeof customerLoginSchema>;
type RegisterValues = z.output<typeof customerRegisterSchema>;
type ForgotValues = z.output<typeof forgotPasswordSchema>;

export function LoginPage() {
  const { customer, loginCustomer } = useCustomer();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTo = searchParams.get('redirect') || '/account';
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(customerLoginSchema) });

  if (customer) {
    return <Navigate to={redirectTo} replace />;
  }

  const onSubmit = async (values: LoginValues) => {
    setErrorMsg(null);
    try {
      await loginCustomer(values.email, values.password);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in');
    }
  };

  return (
    <section className="mx-auto max-w-md px-4 py-14 sm:px-6">
      <div className="rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-card sm:p-8">
        <p className="text-xs font-medium uppercase tracking-wider text-ink-secondary">
          Customer Account
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold text-ink-primary">Sign In</h1>
        <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
          Access your saved bag, wishlist, delivery addresses, and ANEXIA orders.
        </p>

        {errorMsg && (
          <div role="alert" className="mt-4 rounded-btn bg-[#FBEBEC] p-3 text-xs text-status-error">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4" noValidate>
          <div>
            <label htmlFor="login-email" className="block text-xs font-semibold">
              Email Address
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              {...register('email')}
              className="mt-1 h-11 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
            {errors.email && (
              <p className="mt-1 text-xs text-status-error">{errors.email.message}</p>
            )}
          </div>
          <div>
            <label htmlFor="login-password" className="block text-xs font-semibold">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              {...register('password')}
              className="mt-1 h-11 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
            {errors.password && (
              <p className="mt-1 text-xs text-status-error">{errors.password.message}</p>
            )}
          </div>
          <Button type="submit" className="w-full" isLoading={isSubmitting}>
            Sign In
          </Button>
        </form>

        <div className="mt-5 flex items-center justify-between text-xs">
          <Link to="/forgot-password" className="text-ink-secondary hover:text-brand-burgundy">
            Forgot password?
          </Link>
          <Link
            to={`/register${redirectTo !== '/account' ? `?redirect=${encodeURIComponent(redirectTo)}` : ''}`}
            className="font-semibold text-brand-burgundy hover:underline"
          >
            Create Account
          </Link>
        </div>
      </div>
    </section>
  );
}

export function RegisterPage() {
  const { customer, registerCustomer } = useCustomer();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTo = searchParams.get('redirect') || '/account';
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmNotice, setConfirmNotice] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(customerRegisterSchema) });

  if (customer) {
    return <Navigate to={redirectTo} replace />;
  }

  const onSubmit = async (values: RegisterValues) => {
    setErrorMsg(null);
    setConfirmNotice(null);
    try {
      const res = await registerCustomer({
        fullName: values.fullName,
        email: values.email,
        phone: values.phone,
        password: values.password,
      });
      if (res.confirmationRequired) {
        setConfirmNotice(
          'Account created. If email confirmation is enabled on your account, check your inbox before signing in.',
        );
      } else {
        navigate(redirectTo, { replace: true });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to register');
    }
  };

  return (
    <section className="mx-auto max-w-md px-4 py-14 sm:px-6">
      <div className="rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-card sm:p-8">
        <p className="text-xs font-medium uppercase tracking-wider text-ink-secondary">
          Customer Account
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold text-ink-primary">Create Account</h1>

        {errorMsg && (
          <div role="alert" className="mt-4 rounded-btn bg-[#FBEBEC] p-3 text-xs text-status-error">
            {errorMsg}
          </div>
        )}
        {confirmNotice && (
          <div
            role="status"
            className="mt-4 rounded-btn border border-status-success/40 bg-[#EDF6F1] p-3 text-xs text-status-success"
          >
            {confirmNotice}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4" noValidate>
          <div>
            <label htmlFor="reg-name" className="block text-xs font-semibold">
              Full Name *
            </label>
            <input
              id="reg-name"
              autoComplete="name"
              {...register('fullName')}
              className="mt-1 h-11 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
            {errors.fullName && (
              <p className="mt-1 text-xs text-status-error">{errors.fullName.message}</p>
            )}
          </div>
          <div>
            <label htmlFor="reg-email" className="block text-xs font-semibold">
              Email Address *
            </label>
            <input
              id="reg-email"
              type="email"
              autoComplete="email"
              {...register('email')}
              className="mt-1 h-11 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
            {errors.email && (
              <p className="mt-1 text-xs text-status-error">{errors.email.message}</p>
            )}
          </div>
          <div>
            <label htmlFor="reg-phone" className="block text-xs font-semibold">
              Mobile Number (optional, 10 digits)
            </label>
            <input
              id="reg-phone"
              autoComplete="tel"
              {...register('phone')}
              className="mt-1 h-11 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
            {errors.phone && (
              <p className="mt-1 text-xs text-status-error">{errors.phone.message}</p>
            )}
          </div>
          <div>
            <label htmlFor="reg-password" className="block text-xs font-semibold">
              Password (min 8 characters) *
            </label>
            <input
              id="reg-password"
              type="password"
              autoComplete="new-password"
              {...register('password')}
              className="mt-1 h-11 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
            {errors.password && (
              <p className="mt-1 text-xs text-status-error">{errors.password.message}</p>
            )}
          </div>
          <Button type="submit" className="w-full" isLoading={isSubmitting}>
            Create Account
          </Button>
        </form>

        <p className="mt-5 text-center text-xs text-ink-secondary">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-brand-burgundy hover:underline">
            Sign In
          </Link>
        </p>
      </div>
    </section>
  );
}

export function ForgotPasswordPage() {
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(forgotPasswordSchema) });

  const onSubmit = async (values: ForgotValues) => {
    setErrorMsg(null);
    setSentNotice(null);
    try {
      await sendCustomerPasswordReset(values.email);
      setSentNotice(
        'If an account exists for that email address, password recovery instructions have been sent.',
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send reset request');
    }
  };

  return (
    <section className="mx-auto max-w-md px-4 py-14 sm:px-6">
      <div className="rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-card sm:p-8">
        <p className="text-xs font-medium uppercase tracking-wider text-ink-secondary">
          Account Recovery
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold text-ink-primary">Reset Password</h1>
        <p className="mt-1 text-xs text-ink-secondary">
          Enter the email registered with your ANEXIA account.
        </p>

        {errorMsg && (
          <div role="alert" className="mt-4 rounded-btn bg-[#FBEBEC] p-3 text-xs text-status-error">
            {errorMsg}
          </div>
        )}
        {sentNotice && (
          <div
            role="status"
            className="mt-4 rounded-btn border border-status-success/40 bg-[#EDF6F1] p-3 text-xs text-status-success"
          >
            {sentNotice}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4" noValidate>
          <div>
            <label htmlFor="fp-email" className="block text-xs font-semibold">
              Email Address
            </label>
            <input
              id="fp-email"
              type="email"
              {...register('email')}
              className="mt-1 h-11 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
            />
            {errors.email && (
              <p className="mt-1 text-xs text-status-error">{errors.email.message}</p>
            )}
          </div>
          <Button type="submit" className="w-full" isLoading={isSubmitting}>
            Send Reset Link
          </Button>
        </form>

        <p className="mt-5 text-center text-xs">
          <Link to="/login" className="font-semibold text-brand-burgundy hover:underline">
            Back to Sign In
          </Link>
        </p>
      </div>
    </section>
  );
}
