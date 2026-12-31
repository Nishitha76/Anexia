import type { ButtonHTMLAttributes } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'text' | 'dark-surface' | 'champagne';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  isLoading?: boolean;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-brand-burgundy text-ink-on-dark hover:bg-brand-burgundy-deep border border-brand-burgundy',
  secondary: 'bg-surface-pearl text-ink-primary border border-line-strong hover:bg-surface-sand',
  text: 'bg-transparent text-ink-primary underline underline-offset-4 hover:text-brand-burgundy-soft border border-transparent px-1',
  'dark-surface':
    'bg-surface-pearl text-ink-primary hover:bg-surface-sand border border-transparent',
  champagne: 'bg-surface-sand text-ink-primary hover:bg-surface-stone border border-line-strong',
};

/**
 * Accessible button primitive with clean minimal styling.
 */
export function Button({
  variant = 'primary',
  isLoading = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  const isDisabled = disabled || isLoading;

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={isLoading || undefined}
      className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-btn px-5 text-sm font-medium transition-colors duration-fast ease-standard focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-burgundy disabled:cursor-not-allowed disabled:opacity-55 ${variantClasses[variant]} ${className}`}
      {...props}
    >
      {isLoading ? 'Please wait...' : children}
    </button>
  );
}
