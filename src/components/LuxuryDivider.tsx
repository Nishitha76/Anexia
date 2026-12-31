import type { ReactNode } from 'react';

/**
 * Simple clean section heading with optional eyebrow, subtitle, and trailing action.
 */
export function EditorialSectionHeader({
  eyebrow,
  title,
  subtitle,
  action,
  align = 'center',
  headingLevel = 'h2',
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  action?: ReactNode;
  align?: 'center' | 'left';
  headingLevel?: 'h1' | 'h2';
}) {
  const HeadingTag = headingLevel;

  if (align === 'left') {
    return (
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line-subtle pb-4">
        <div>
          {eyebrow && (
            <p className="text-xs font-medium uppercase tracking-wider text-ink-secondary">
              {eyebrow}
            </p>
          )}
          <HeadingTag className="mt-1 text-2xl font-semibold tracking-tight text-ink-primary md:text-3xl">
            {title}
          </HeadingTag>
          {subtitle && <p className="mt-1.5 max-w-2xl text-sm text-ink-secondary">{subtitle}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl text-center">
      {eyebrow && (
        <p className="text-xs font-medium uppercase tracking-wider text-ink-secondary">{eyebrow}</p>
      )}
      <HeadingTag className="mt-1 text-2xl font-semibold tracking-tight text-ink-primary md:text-3xl">
        {title}
      </HeadingTag>
      {subtitle && <p className="mt-2 text-sm text-ink-secondary">{subtitle}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}
