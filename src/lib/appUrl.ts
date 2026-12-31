import { env } from '@/lib/env';

function normalizeOrigin(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

/**
 * Resolves the canonical public application URL from VITE_APP_URL first,
 * falling back cleanly to window.location.origin when running in a browser.
 */
export function getCanonicalAppUrl(): string {
  const configured = normalizeOrigin(env.VITE_APP_URL ?? '');
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return normalizeOrigin(window.location.origin);
  }
  return '';
}

/**
 * Builds an absolute redirect URL for Supabase Auth flows (password reset, staff invites)
 * without hardcoding localhost or assuming browser origin when VITE_APP_URL is configured.
 */
export function buildAppRedirectUrl(pathname: string): string | undefined {
  const base = getCanonicalAppUrl();
  if (!base) return undefined;
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${base}${cleanPath}`;
}
