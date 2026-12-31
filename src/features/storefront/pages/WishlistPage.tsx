import { Link } from 'react-router-dom';
import { Button } from '@/components/Button';
import { EditorialSectionHeader } from '@/components/LuxuryDivider';
import { ProductCard } from '../components/ProductCard';
import { useCustomer } from '../context/customerContextValue';

export function WishlistPage() {
  const { customer, isLoading, wishlistEntries } = useCustomer();

  return (
    <section className="mx-auto max-w-container px-4 py-12 sm:px-6 lg:px-10">
      <EditorialSectionHeader
        eyebrow="Saved Essentials"
        title="Your Wishlist"
        align="left"
        headingLevel="h1"
      />

      {isLoading ? (
        <p className="mt-8 text-sm text-ink-secondary">Loading wishlist...</p>
      ) : !customer ? (
        <div className="mt-8 rounded-card border border-line-subtle bg-surface-pearl p-8 text-center shadow-soft">
          <h2 className="font-display text-2xl text-ink-primary">
            Sign in to save items to your Wishlist
          </h2>
          <p className="mt-2 text-sm text-ink-secondary">
            Wishlists are stored securely per customer account in Supabase so your saved essentials
            follow you across devices.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link to="/login?redirect=%2Fwishlist">
              <Button variant="primary">Sign In</Button>
            </Link>
            <Link to="/register?redirect=%2Fwishlist">
              <Button variant="secondary">Create Account</Button>
            </Link>
          </div>
        </div>
      ) : wishlistEntries.length === 0 ? (
        <div className="mt-8 rounded-card border border-line-subtle bg-surface-pearl p-8 text-center shadow-soft">
          <h2 className="font-display text-2xl text-ink-primary">No saved products yet</h2>
          <p className="mt-2 text-sm text-ink-secondary">
            Tap the heart icon on any ANEXIA product to keep it here for later.
          </p>
          <div className="mt-6">
            <Link to="/shop">
              <Button variant="primary">Explore Shop</Button>
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-3 lg:grid-cols-4">
          {wishlistEntries.map((entry) => (
            <ProductCard key={entry.id} product={entry.product} />
          ))}
        </div>
      )}
    </section>
  );
}
