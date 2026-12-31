import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { App } from '@/app/App';
import * as storefrontService from '@/services/storefrontService';
import * as customerAccountService from '@/services/customerAccountService';

describe('ANEXIA Phase 2 Customer Storefront App Shell', () => {
  it('renders ANEXIA Storefront on / without legacy ALOURE or VELORIA', async () => {
    vi.spyOn(customerAccountService, 'getCustomerAuthSession').mockResolvedValueOnce(null);
    vi.spyOn(storefrontService, 'getStorefrontOverview').mockResolvedValueOnce({
      settings: {
        storeName: 'ANEXIA',
        defaultCurrency: 'INR',
        locale: 'en-IN',
        timezone: 'Asia/Kolkata',
        seoDefaultTitle: 'ANEXIA — Skincare & Beauty',
        seoDefaultDescription: 'Skincare & beauty',
      },
      categories: [
        {
          id: 'c1',
          parentId: null,
          slug: 'face-care',
          name: 'Face Care',
          description: 'Serums & cleansers',
          imageStoragePath: '',
          sortOrder: 1,
        },
      ],
      brands: [],
      banners: [],
      featuredProducts: [],
      approvedReviews: [],
      journalPosts: [],
      publicCoupons: [],
      shippingRules: [],
    });

    render(<App />);

    expect(
      await screen.findByRole('heading', { name: /thoughtful skincare/i }, { timeout: 25000 }),
    ).toBeInTheDocument();
    const logos = screen.getAllByRole('img', { name: 'ANEXIA' });
    expect(logos.length).toBeGreaterThanOrEqual(1);
    expect(document.body.textContent).not.toMatch(/veloria/i);
    expect(document.body.textContent).not.toMatch(/alour[eé]/i);
  }, 30000);
});
