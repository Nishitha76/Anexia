import { describe, expect, it } from 'vitest';
import {
  calculateGstBreakdown,
  evaluateGstSetupReadiness,
  inrToPaise,
  isValidIndianGstin,
  paiseToInr,
} from '@/lib/gstEngine';
import { renderInvoiceHtmlDocument } from '@/lib/invoiceGenerator';

describe('Phase 4 India GST Integer-Paise Engine & Invoice Generator', () => {
  it('charges zero GST when registration status is pending_verification or unregistered', () => {
    for (const status of [
      'pending_verification',
      'unregistered',
      'registered_composition',
    ] as const) {
      const result = calculateGstBreakdown({
        gstRegistrationStatus: status,
        sellerState: 'Maharashtra',
        customerState: 'Maharashtra',
        taxPricingMode: 'exclusive',
        couponDiscountPaise: 0,
        lines: [
          {
            variantId: 'v1',
            sku: 'ALR-VMC-50G',
            productName: 'Velvet Moisture Cream',
            hsnSacCode: '3304',
            quantity: 2,
            unitPricePaise: inrToPaise(899),
            gstRatePercent: 18,
          },
        ],
        shipping: {
          shippingAmountPaise: inrToPaise(99),
          shippingTaxable: true,
          shippingGstRatePercent: 18,
        },
      });

      expect(result.gstActive).toBe(false);
      expect(result.supplyType).toBe('none');
      expect(result.totalTaxPaise).toBe(0);
      expect(result.totalCgstPaise).toBe(0);
      expect(result.totalSgstPaise).toBe(0);
      expect(result.totalIgstPaise).toBe(0);
      expect(result.grandTotalPaise).toBe(inrToPaise(899 * 2 + 99));
      expect(result.configWarnings.length).toBeGreaterThan(0);
    }
  });

  it('computes intrastate CGST+SGST exclusively (never IGST) in tax-exclusive mode', () => {
    const result = calculateGstBreakdown({
      gstRegistrationStatus: 'registered_regular',
      sellerState: ' Maharashtra ',
      customerState: 'maharashtra',
      taxPricingMode: 'exclusive',
      couponDiscountPaise: 0,
      lines: [
        {
          variantId: 'v1',
          sku: 'ALR-VMC-50G',
          productName: 'Velvet Moisture Cream',
          hsnSacCode: '33049910',
          quantity: 1,
          unitPricePaise: 100000, // ₹1,000.00
          gstRatePercent: 18,
        },
      ],
      shipping: {
        shippingAmountPaise: 0,
        shippingTaxable: false,
        shippingGstRatePercent: 0,
      },
    });

    expect(result.gstActive).toBe(true);
    expect(result.supplyType).toBe('intrastate');
    expect(result.totalCgstPaise).toBe(9000);
    expect(result.totalSgstPaise).toBe(9000);
    expect(result.totalIgstPaise).toBe(0);
    expect(result.totalTaxPaise).toBe(18000);
    expect(result.grandTotalPaise).toBe(118000);
    expect(result.totalTaxablePaise + result.totalTaxPaise).toBe(result.grandTotalPaise);
  });

  it('computes interstate IGST exclusively (never CGST/SGST) across 5/12/18/28% slabs', () => {
    for (const rate of [0, 5, 12, 18, 28]) {
      const result = calculateGstBreakdown({
        gstRegistrationStatus: 'registered_regular',
        sellerState: 'Maharashtra',
        customerState: 'Karnataka',
        taxPricingMode: 'exclusive',
        couponDiscountPaise: 0,
        lines: [
          {
            variantId: 'v1',
            sku: 'SKU-TEST',
            productName: 'Serum',
            hsnSacCode: '3304',
            quantity: 1,
            unitPricePaise: 100000,
            gstRatePercent: rate,
          },
        ],
        shipping: {
          shippingAmountPaise: 0,
          shippingTaxable: false,
          shippingGstRatePercent: 0,
        },
      });

      expect(result.totalCgstPaise).toBe(0);
      expect(result.totalSgstPaise).toBe(0);
      expect(result.totalIgstPaise).toBe(rate * 1000);
      expect(result.grandTotalPaise).toBe(100000 + rate * 1000);
    }
  });

  it('extracts GST cleanly in tax-inclusive mode with zero paise reconciliation drift', () => {
    const result = calculateGstBreakdown({
      gstRegistrationStatus: 'registered_regular',
      sellerState: 'Maharashtra',
      customerState: 'Delhi',
      taxPricingMode: 'inclusive',
      couponDiscountPaise: inrToPaise(100),
      lines: [
        {
          variantId: 'v1',
          sku: 'ALR-MRC-50G',
          productName: 'Midnight Renewal Cream',
          hsnSacCode: '3304',
          quantity: 1,
          unitPricePaise: inrToPaise(799),
          gstRatePercent: 18,
        },
        {
          variantId: 'v2',
          sku: 'ALR-GCC-100ML',
          productName: 'Gentle Cloud Cleanser',
          hsnSacCode: '3304',
          quantity: 1,
          unitPricePaise: inrToPaise(481),
          gstRatePercent: 18,
        },
      ],
      shipping: {
        shippingAmountPaise: inrToPaise(118),
        shippingTaxable: true,
        shippingGstRatePercent: 18,
      },
    });

    // Net paid: (799 + 481 - 100) + 118 = ₹1,298.00 = 129800 paise
    expect(result.discountPaise).toBe(10000);
    expect(result.grandTotalPaise).toBe(129800);
    expect(result.totalTaxablePaise + result.totalTaxPaise).toBe(result.grandTotalPaise);
    expect(paiseToInr(result.totalTaxPaise)).toBeCloseTo(198, 2);
  });

  it('prevents binary floating-point rounding drift on fractional paise items', () => {
    const result = calculateGstBreakdown({
      gstRegistrationStatus: 'registered_regular',
      sellerState: 'Tamil Nadu',
      customerState: 'Tamil Nadu',
      taxPricingMode: 'exclusive',
      couponDiscountPaise: 0,
      lines: [
        {
          variantId: 'v1',
          sku: 'ALR-FLOAT',
          productName: 'Lip Balm',
          hsnSacCode: '3304',
          quantity: 3,
          unitPricePaise: inrToPaise(19.99),
          gstRatePercent: 18,
        },
      ],
      shipping: {
        shippingAmountPaise: 0,
        shippingTaxable: false,
        shippingGstRatePercent: 0,
      },
    });

    expect(result.subtotalPaise).toBe(5997);
    expect(Number.isInteger(result.totalTaxPaise)).toBe(true);
    expect(result.totalTaxablePaise + result.totalTaxPaise).toBe(result.grandTotalPaise);
  });

  it('evaluates GST setup readiness and validates Indian GSTIN format cleanly', () => {
    expect(isValidIndianGstin('27AABCU9603R1ZM')).toBe(true);
    expect(isValidIndianGstin('INVALID')).toBe(false);

    const blocked = evaluateGstSetupReadiness({
      gstRegistrationStatus: 'pending_verification',
      legalEntityName: 'Pending owner confirmation',
      gstin: '',
      registeredState: '',
      registeredAddress: '',
      activeRateCount: 0,
    });
    expect(blocked.ready).toBe(false);
    expect(blocked.blockers.length).toBeGreaterThanOrEqual(4);

    const ready = evaluateGstSetupReadiness({
      gstRegistrationStatus: 'registered_regular',
      legalEntityName: 'Anexia Beauty Pvt Ltd',
      gstin: '27AABCU9603R1ZM',
      registeredState: 'Maharashtra',
      registeredAddress: 'Mumbai, MH',
      activeRateCount: 2,
    });
    expect(ready.ready).toBe(true);
    expect(ready.blockers).toEqual([]);
  });

  it('renders invoice HTML cleanly and escapes HTML/XSS payloads', () => {
    const html = renderInvoiceHtmlDocument({
      invoiceNumber: 'ALR-INV-000001',
      invoiceDateIso: '2026-12-07T06:30:00.000Z',
      orderNumber: 'ALR-20261207-ABC123',
      documentKind: 'tax_invoice',
      gstRegistrationStatus: 'registered_regular',
      supplyType: 'intrastate',
      taxPricingMode: 'exclusive',
      seller: {
        brandName: 'ANEXIA',
        legalEntityName: 'Anexia Botanics Pvt Ltd',
        gstin: '27AABCU9603R1ZM',
        registeredAddress: '101 Bandra West, Mumbai',
        registeredState: 'Maharashtra',
        supportEmail: 'care@anexia.example',
        supportPhone: '+91-9999999999',
      },
      buyer: {
        name: '<script>alert(1)</script> Riya',
        email: 'riya@example.com',
        phone: '9876543210',
        addressLine1: '12 Palm Rd',
        addressLine2: '',
        city: 'Mumbai',
        state: 'Maharashtra',
        postalCode: '400050',
      },
      payment: {
        method: 'razorpay',
        status: 'captured',
        razorpayPaymentId: 'pay_test123',
      },
      lines: [
        {
          productName: 'Velvet Moisture Cream',
          variantLabel: '50g',
          sku: 'ALR-VMC-50G',
          hsnSacCode: '33049910',
          quantity: 1,
          unitPricePaise: 100000,
          discountPaise: 0,
          taxableValuePaise: 100000,
          gstRatePercent: 18,
          cgstPaise: 9000,
          sgstPaise: 9000,
          igstPaise: 0,
          lineTotalPaise: 118000,
        },
      ],
      totals: {
        subtotalPaise: 100000,
        discountPaise: 0,
        shippingPaise: 0,
        taxablePaise: 100000,
        cgstPaise: 9000,
        sgstPaise: 9000,
        igstPaise: 0,
        totalTaxPaise: 18000,
        grandTotalPaise: 118000,
      },
      footerNote: 'Computer generated invoice.',
    });

    expect(html).toContain('TAX INVOICE');
    expect(html).toContain('ALR-INV-000001');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});
