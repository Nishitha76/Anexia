import { isRouteErrorResponse, useRouteError } from 'react-router-dom';
import { Button } from '@/components/Button';

export function isStaleChunkError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    /failed to fetch dynamically imported module/i.test(msg) ||
    /importing a module script failed/i.test(msg) ||
    /error loading dynamically imported module/i.test(msg) ||
    /chunkloaderror/i.test(msg)
  );
}

/**
 * Branded React Router errorElement replacing the default developer error page.
 */
export function RouteErrorElement() {
  const error = useRouteError();
  const staleChunk = isStaleChunkError(error);
  const detail = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error
      ? error.message
      : 'An unexpected navigation error occurred.';

  return (
    <div
      role="alert"
      className="mx-auto my-16 max-w-xl rounded-card border border-line-strong bg-surface-pearl p-8 text-center shadow-soft"
    >
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-burgundy">
        {staleChunk ? 'App Update Available' : 'Unexpected Error'}
      </p>
      <h1 className="mt-2 text-2xl font-semibold text-ink-primary">
        {staleChunk ? 'A newer version of ANEXIA is live' : 'We could not open this page'}
      </h1>
      <p className="mt-3 text-sm text-ink-secondary">
        {staleChunk
          ? 'Your browser cached an older release while a new deployment finished. Refresh to load the latest version.'
          : detail}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Button variant="primary" onClick={() => window.location.reload()}>
          Reload Page
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            window.location.href = import.meta.env.BASE_URL;
          }}
        >
          Return Home
        </Button>
      </div>
    </div>
  );
}
