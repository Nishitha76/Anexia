import type { ReactNode } from 'react';
import { ShieldOff } from 'lucide-react';

export function StaffPageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col justify-between gap-4 border-b border-line-subtle pb-5 sm:flex-row sm:items-end">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-burgundy-soft">
          ANEXIA Operations
        </p>
        <h1 className="mt-1 font-display text-3xl font-medium text-brand-burgundy-deep">{title}</h1>
        <p className="mt-1 text-sm text-ink-secondary">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}

export function StaffBadge({
  tone = 'neutral',
  children,
}: {
  tone?: 'neutral' | 'success' | 'warning' | 'error' | 'brand';
  children: ReactNode;
}) {
  const palette: Record<string, string> = {
    neutral: 'bg-surface-sand text-ink-secondary border-line-subtle',
    success: 'bg-[#E9F4EE] text-status-success border-status-success/30',
    warning: 'bg-[#FBF4E6] text-status-warning border-status-warning/30',
    error: 'bg-[#FBEBEC] text-status-error border-status-error/30',
    brand: 'bg-brand-burgundy/10 text-brand-burgundy border-brand-burgundy/30',
  };

  return (
    <span
      className={`inline-flex items-center rounded-pill border px-2.5 py-0.5 text-xs font-semibold ${palette[tone]}`}
    >
      {children}
    </span>
  );
}

export function StaffStateBox({
  isLoading,
  error,
  isEmpty,
  emptyTitle,
  emptyDescription,
  children,
}: {
  isLoading: boolean;
  error?: Error | null;
  isEmpty?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  children: ReactNode;
}) {
  if (isLoading) {
    return (
      <div className="rounded-card border border-line-subtle bg-surface-pearl p-8 text-center text-sm text-ink-secondary">
        Loading real-time operational records...
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="rounded-card border border-status-error/40 bg-[#FBEBEC] p-6 text-sm text-status-error"
      >
        <p className="font-semibold">Unable to load operational data</p>
        <p className="mt-1 text-xs">{error.message}</p>
      </div>
    );
  }

  if (isEmpty) {
    return (
      <div className="rounded-card border border-line-subtle bg-surface-pearl p-10 text-center">
        <p className="font-display text-xl text-ink-primary">{emptyTitle ?? 'No records yet'}</p>
        {emptyDescription && <p className="mt-1 text-sm text-ink-secondary">{emptyDescription}</p>}
      </div>
    );
  }

  return <>{children}</>;
}

export function StaffAccessDenied({ permissionLabel }: { permissionLabel: string }) {
  return (
    <div
      role="alert"
      className="rounded-card border border-status-error/30 bg-[#FBEBEC] p-8 text-center"
    >
      <ShieldOff className="mx-auto h-7 w-7 text-status-error" aria-hidden="true" />
      <h2 className="mt-3 font-display text-2xl text-ink-primary">Access Denied</h2>
      <p className="mt-1 text-sm text-ink-secondary">
        Your active role does not include permission for <code>{permissionLabel}</code>.
      </p>
    </div>
  );
}
