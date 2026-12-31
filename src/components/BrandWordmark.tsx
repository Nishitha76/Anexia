interface BrandWordmarkProps {
  tone?: 'dark' | 'light';
  responsive?: boolean;
  className?: string;
}

/**
 * Clean typographic ANEXIA wordmark used across headers, footers, and sign-in cards.
 */
export function BrandWordmark({
  tone = 'dark',
  responsive = false,
  className = '',
}: BrandWordmarkProps) {
  const toneClass = tone === 'light' ? 'text-ink-on-dark' : 'text-ink-primary';
  const sizeClass = responsive ? 'text-lg sm:text-xl' : 'text-xl';

  return (
    <span
      role="img"
      aria-label="ANEXIA"
      className={`inline-flex items-center font-semibold uppercase tracking-[0.2em] select-none ${sizeClass} ${toneClass} ${className}`.trim()}
    >
      ANEXIA
    </span>
  );
}
