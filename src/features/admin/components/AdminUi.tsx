import type { ReactNode } from 'react';
import { Button } from '@/components/Button';

export function AdminPageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 border-b border-line-subtle pb-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-3xl font-medium text-brand-burgundy-deep">{title}</h1>
        {description && <p className="mt-1 text-sm text-ink-secondary">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

type BadgeTone = 'neutral' | 'success' | 'warning' | 'error' | 'burgundy';

const badgeClasses: Record<BadgeTone, string> = {
  neutral: 'bg-surface-sand text-ink-primary border-line-subtle',
  success: 'bg-[#E6F2EC] text-status-success border-status-success/25',
  warning: 'bg-[#F9EFE0] text-status-warning border-status-warning/25',
  error: 'bg-[#FBEBEC] text-status-error border-status-error/25',
  burgundy: 'bg-brand-burgundy/10 text-brand-burgundy border-brand-burgundy/25',
};

export function AdminBadge({
  tone = 'neutral',
  children,
}: {
  tone?: BadgeTone;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-btn border px-2 py-0.5 text-xs font-semibold ${badgeClasses[tone]}`}
    >
      {children}
    </span>
  );
}

export function AdminStateBox({
  isLoading,
  error,
  isEmpty,
  emptyTitle,
  emptyDescription,
  children,
}: {
  isLoading: boolean;
  error: Error | null;
  isEmpty: boolean;
  emptyTitle: string;
  emptyDescription?: string;
  children: ReactNode;
}) {
  if (isLoading) {
    return (
      <div className="rounded-card border border-line-subtle bg-surface-pearl p-8 text-sm text-ink-secondary">
        Loading records...
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="rounded-card border border-status-error/30 bg-[#FBEBEC] p-6 text-sm text-status-error"
      >
        <p className="font-semibold">Unable to load records</p>
        <p className="mt-1">{error.message}</p>
      </div>
    );
  }

  if (isEmpty) {
    return (
      <div className="rounded-card border border-line-subtle bg-surface-pearl p-8 text-center">
        <p className="font-semibold text-ink-primary">{emptyTitle}</p>
        {emptyDescription && <p className="mt-1 text-sm text-ink-secondary">{emptyDescription}</p>}
      </div>
    );
  }

  return <>{children}</>;
}

export function PaginationBar({
  page,
  totalItems,
  pageSize,
  onPageChange,
}: {
  page: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize) return null;

  return (
    <div className="mt-4 flex items-center justify-between border-t border-line-subtle pt-4 text-xs text-ink-secondary">
      <span>
        Page {page} of {totalPages} ({totalItems} records)
      </span>
      <div className="flex gap-2">
        <Button
          variant="secondary"
          className="min-h-[36px] px-3 text-xs"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </Button>
        <Button
          variant="secondary"
          className="min-h-[36px] px-3 text-xs"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

export function ConfirmActionModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  isPending = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  isPending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
    >
      <div className="w-full max-w-md rounded-card border border-line-strong bg-surface-pearl p-6 shadow-overlay">
        <h2 id="confirm-dialog-title" className="font-display text-2xl text-ink-primary">
          {title}
        </h2>
        <p className="mt-2 text-sm text-ink-secondary">{message}</p>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="secondary" onClick={onCancel} disabled={isPending}>
            Cancel
          </Button>
          <Button variant="primary" onClick={onConfirm} isLoading={isPending}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
