import { Link } from 'react-router-dom';
import { Button } from '@/components/Button';

export function NotFoundPage() {
  return (
    <section className="mx-auto max-w-container px-4 py-20 text-center sm:px-6 lg:px-8">
      <div className="mx-auto max-w-md rounded-card border border-line-subtle bg-surface-pearl p-8 shadow-soft">
        <p className="text-xs font-medium uppercase tracking-wider text-ink-secondary">
          404 · Not Found
        </p>
        <h1 className="mt-2 text-3xl font-semibold text-ink-primary">Page not found</h1>
        <p className="mt-2 text-sm text-ink-secondary">
          The requested ANEXIA page does not exist or has moved.
        </p>
        <div className="mt-6">
          <Link to="/">
            <Button variant="primary">Return to storefront</Button>
          </Link>
        </div>
      </div>
    </section>
  );
}
