/**
 * Deterministic integer-paise India GST and invoice calculation engine.
 * Every monetary intermediate is computed in integer paise (1 INR = 100 paise)
 * to eliminate IEEE-754 binary floating-point rounding drift.
 */

export type GstRegistrationStatus =
  'pending_verification' | 'unregistered' | 'registered_regular' | 'registered_composition';

export type TaxPricingMode = 'exclusive' | 'inclusive';
export type GstSupplyType = 'none' | 'intrastate' | 'interstate';

export interface GstLineInput {
  variantId: string;
  sku: string;
  productName: string;
  hsnSacCode: string;
  quantity: number;
  unitPricePaise: number;
  gstRatePercent: number;
}

export interface GstShippingInput {
  shippingAmountPaise: number;
  shippingTaxable: boolean;
  shippingGstRatePercent: number;
  shippingSacCode?: string;
}

export interface GstCalculationInput {
  gstRegistrationStatus: GstRegistrationStatus;
  sellerState: string;
  customerState: string;
  taxPricingMode: TaxPricingMode;
  couponDiscountPaise: number;
  lines: GstLineInput[];
  shipping: GstShippingInput;
}

export interface GstLineBreakdown {
  variantId: string;
  sku: string;
  productName: string;
  hsnSacCode: string;
  quantity: number;
  unitPricePaise: number;
  grossLinePaise: number;
  discountAllocatedPaise: number;
  taxableValuePaise: number;
  gstRatePercent: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  lineTotalPaise: number;
}

export interface GstTaxComponentSummary {
  componentCode: 'CGST' | 'SGST' | 'IGST';
  componentName: string;
  ratePercent: number;
  taxablePaise: number;
  taxPaise: number;
}

export interface GstCalculationResult {
  gstActive: boolean;
  supplyType: GstSupplyType;
  taxPricingMode: TaxPricingMode;
  subtotalPaise: number;
  discountPaise: number;
  shippingBasePaise: number;
  shippingTaxablePaise: number;
  shippingCgstPaise: number;
  shippingSgstPaise: number;
  shippingIgstPaise: number;
  shippingTotalTaxPaise: number;
  shippingTotalPaise: number;
  totalTaxablePaise: number;
  totalCgstPaise: number;
  totalSgstPaise: number;
  totalIgstPaise: number;
  totalTaxPaise: number;
  grandTotalPaise: number;
  lines: GstLineBreakdown[];
  taxLines: GstTaxComponentSummary[];
  configWarnings: string[];
}

export function inrToPaise(inr: number): number {
  if (!Number.isFinite(inr)) return 0;
  return Math.round(inr * 100);
}

export function paiseToInr(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return Number((Math.trunc(paise) / 100).toFixed(2));
}

export function normalizeIndianState(state: string): string {
  return state.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function isValidIndianGstin(gstin: string): boolean {
  const clean = gstin.trim().toUpperCase();
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(clean);
}

export function evaluateGstSetupReadiness(params: {
  gstRegistrationStatus: string;
  legalEntityName: string;
  gstin: string;
  registeredState: string;
  registeredAddress: string;
  activeRateCount: number;
}): { ready: boolean; blockers: string[] } {
  const blockers: string[] = [];
  if (params.gstRegistrationStatus !== 'registered_regular') {
    blockers.push(
      `GST registration status is "${params.gstRegistrationStatus}"; regular GST tax invoices require "registered_regular".`,
    );
  }
  if (!params.legalEntityName.trim() || /pending/i.test(params.legalEntityName)) {
    blockers.push('Legal business entity name is missing or still marked pending.');
  }
  if (params.gstRegistrationStatus === 'registered_regular' && !isValidIndianGstin(params.gstin)) {
    blockers.push('A valid 15-character Indian GSTIN is required before charging regular GST.');
  }
  if (!params.registeredState.trim()) {
    blockers.push('Seller registered state is required to determine CGST+SGST vs IGST.');
  }
  if (!params.registeredAddress.trim()) {
    blockers.push('Seller registered business address is required on compliant tax invoices.');
  }
  if (params.activeRateCount === 0) {
    blockers.push('No active GST tax profiles/rates are configured.');
  }
  return { ready: blockers.length === 0, blockers };
}

function allocateDiscountProportionally(
  grossAmounts: number[],
  totalDiscountPaise: number,
): number[] {
  const totalGross = grossAmounts.reduce((sum, v) => sum + v, 0);
  if (totalGross <= 0 || totalDiscountPaise <= 0) {
    return grossAmounts.map(() => 0);
  }
  const cappedDiscount = Math.min(Math.trunc(totalDiscountPaise), totalGross);
  const rawShares = grossAmounts.map((g) => (cappedDiscount * g) / totalGross);
  const floors = rawShares.map((s) => Math.floor(s));
  let remainder = cappedDiscount - floors.reduce((sum, v) => sum + v, 0);

  const ranked = rawShares
    .map((s, idx) => ({ idx, frac: s - Math.floor(s) }))
    .sort((a, b) => b.frac - a.frac || a.idx - b.idx);

  let cursor = 0;
  while (remainder > 0 && ranked.length > 0) {
    const target = ranked[cursor % ranked.length];
    if (floors[target.idx] < grossAmounts[target.idx]) {
      floors[target.idx] += 1;
      remainder -= 1;
    }
    cursor += 1;
  }
  return floors;
}

function splitExclusiveTaxPaise(
  taxablePaise: number,
  ratePercent: number,
  supplyType: GstSupplyType,
): {
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  grossPaise: number;
} {
  if (taxablePaise <= 0 || supplyType === 'none' || ratePercent <= 0) {
    return {
      taxablePaise,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      totalTaxPaise: 0,
      grossPaise: taxablePaise,
    };
  }
  const totalTaxPaise = Math.round((taxablePaise * ratePercent) / 100);
  if (supplyType === 'interstate') {
    return {
      taxablePaise,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: totalTaxPaise,
      totalTaxPaise,
      grossPaise: taxablePaise + totalTaxPaise,
    };
  }
  const cgstPaise = Math.floor(totalTaxPaise / 2);
  const sgstPaise = totalTaxPaise - cgstPaise;
  return {
    taxablePaise,
    cgstPaise,
    sgstPaise,
    igstPaise: 0,
    totalTaxPaise,
    grossPaise: taxablePaise + totalTaxPaise,
  };
}

function splitInclusiveTaxPaise(
  grossPaise: number,
  ratePercent: number,
  supplyType: GstSupplyType,
): {
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  grossPaise: number;
} {
  if (grossPaise <= 0 || supplyType === 'none' || ratePercent <= 0) {
    return {
      taxablePaise: grossPaise,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      totalTaxPaise: 0,
      grossPaise,
    };
  }
  const taxablePaise = Math.round((grossPaise * 100) / (100 + ratePercent));
  const totalTaxPaise = Math.max(0, grossPaise - taxablePaise);
  if (supplyType === 'interstate') {
    return {
      taxablePaise,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: totalTaxPaise,
      totalTaxPaise,
      grossPaise,
    };
  }
  const cgstPaise = Math.floor(totalTaxPaise / 2);
  const sgstPaise = totalTaxPaise - cgstPaise;
  return {
    taxablePaise,
    cgstPaise,
    sgstPaise,
    igstPaise: 0,
    totalTaxPaise,
    grossPaise,
  };
}

/**
 * Calculates authoritative GST breakup for order lines and shipping in integer paise.
 * Guarantees CGST+SGST and IGST are mutually exclusive, zero tax is added while unregistered
 * or pending verification, and sum(taxable) + sum(tax) === grandTotalPaise.
 */
export function calculateGstBreakdown(input: GstCalculationInput): GstCalculationResult {
  const warnings: string[] = [];
  const normSellerState = normalizeIndianState(input.sellerState);
  const normCustomerState = normalizeIndianState(input.customerState);

  let supplyType: GstSupplyType = 'none';
  const isRegisteredRegular = input.gstRegistrationStatus === 'registered_regular';

  if (!isRegisteredRegular) {
    warnings.push(`GST is not charged while store status is "${input.gstRegistrationStatus}".`);
  } else if (!normSellerState || !normCustomerState) {
    warnings.push('Seller or delivery state is missing; GST supply type could not be verified.');
  } else {
    supplyType = normSellerState === normCustomerState ? 'intrastate' : 'interstate';
  }

  const gstActive = isRegisteredRegular && supplyType !== 'none';
  const grossLines = input.lines.map(
    (l) => Math.max(0, Math.trunc(l.unitPricePaise)) * Math.max(0, Math.trunc(l.quantity)),
  );
  const subtotalPaise = grossLines.reduce((sum, v) => sum + v, 0);
  const allocatedDiscounts = allocateDiscountProportionally(grossLines, input.couponDiscountPaise);
  const discountPaise = allocatedDiscounts.reduce((sum, v) => sum + v, 0);

  const lines: GstLineBreakdown[] = input.lines.map((line, index) => {
    const grossLinePaise = grossLines[index] ?? 0;
    const discountAllocatedPaise = allocatedDiscounts[index] ?? 0;
    const postDiscountPaise = Math.max(0, grossLinePaise - discountAllocatedPaise);
    const ratePercent = gstActive && line.gstRatePercent > 0 ? line.gstRatePercent : 0;

    const split =
      input.taxPricingMode === 'inclusive'
        ? splitInclusiveTaxPaise(postDiscountPaise, ratePercent, supplyType)
        : splitExclusiveTaxPaise(postDiscountPaise, ratePercent, supplyType);

    return {
      variantId: line.variantId,
      sku: line.sku,
      productName: line.productName,
      hsnSacCode: line.hsnSacCode,
      quantity: Math.max(0, Math.trunc(line.quantity)),
      unitPricePaise: Math.max(0, Math.trunc(line.unitPricePaise)),
      grossLinePaise,
      discountAllocatedPaise,
      taxableValuePaise: split.taxablePaise,
      gstRatePercent: ratePercent,
      cgstPaise: split.cgstPaise,
      sgstPaise: split.sgstPaise,
      igstPaise: split.igstPaise,
      totalTaxPaise: split.totalTaxPaise,
      lineTotalPaise: split.grossPaise,
    };
  });

  const shippingBasePaise = Math.max(0, Math.trunc(input.shipping.shippingAmountPaise));
  const shippingRate =
    gstActive && input.shipping.shippingTaxable && input.shipping.shippingGstRatePercent > 0
      ? input.shipping.shippingGstRatePercent
      : 0;
  const shippingSplit =
    input.taxPricingMode === 'inclusive'
      ? splitInclusiveTaxPaise(shippingBasePaise, shippingRate, supplyType)
      : splitExclusiveTaxPaise(shippingBasePaise, shippingRate, supplyType);

  const totalTaxablePaise =
    lines.reduce((sum, l) => sum + l.taxableValuePaise, 0) + shippingSplit.taxablePaise;
  const totalCgstPaise = lines.reduce((sum, l) => sum + l.cgstPaise, 0) + shippingSplit.cgstPaise;
  const totalSgstPaise = lines.reduce((sum, l) => sum + l.sgstPaise, 0) + shippingSplit.sgstPaise;
  const totalIgstPaise = lines.reduce((sum, l) => sum + l.igstPaise, 0) + shippingSplit.igstPaise;
  const totalTaxPaise = totalCgstPaise + totalSgstPaise + totalIgstPaise;
  const grandTotalPaise =
    lines.reduce((sum, l) => sum + l.lineTotalPaise, 0) + shippingSplit.grossPaise;

  const summaryMap = new Map<string, GstTaxComponentSummary>();
  const addSummary = (
    componentCode: 'CGST' | 'SGST' | 'IGST',
    componentName: string,
    ratePercent: number,
    taxablePaise: number,
    taxPaise: number,
  ) => {
    if (taxPaise <= 0 && ratePercent <= 0) return;
    const key = `${componentCode}:${ratePercent}`;
    const existing = summaryMap.get(key);
    if (existing) {
      existing.taxablePaise += taxablePaise;
      existing.taxPaise += taxPaise;
    } else {
      summaryMap.set(key, { componentCode, componentName, ratePercent, taxablePaise, taxPaise });
    }
  };

  for (const line of lines) {
    if (supplyType === 'intrastate' && line.gstRatePercent > 0) {
      const halfRate = Number((line.gstRatePercent / 2).toFixed(2));
      addSummary('CGST', 'Central GST', halfRate, line.taxableValuePaise, line.cgstPaise);
      addSummary('SGST', 'State GST', halfRate, line.taxableValuePaise, line.sgstPaise);
    } else if (supplyType === 'interstate' && line.gstRatePercent > 0) {
      addSummary(
        'IGST',
        'Integrated GST',
        line.gstRatePercent,
        line.taxableValuePaise,
        line.igstPaise,
      );
    }
  }

  if (shippingRate > 0) {
    if (supplyType === 'intrastate') {
      const halfRate = Number((shippingRate / 2).toFixed(2));
      addSummary(
        'CGST',
        'Central GST',
        halfRate,
        shippingSplit.taxablePaise,
        shippingSplit.cgstPaise,
      );
      addSummary(
        'SGST',
        'State GST',
        halfRate,
        shippingSplit.taxablePaise,
        shippingSplit.sgstPaise,
      );
    } else if (supplyType === 'interstate') {
      addSummary(
        'IGST',
        'Integrated GST',
        shippingRate,
        shippingSplit.taxablePaise,
        shippingSplit.igstPaise,
      );
    }
  }

  return {
    gstActive,
    supplyType,
    taxPricingMode: input.taxPricingMode,
    subtotalPaise,
    discountPaise,
    shippingBasePaise,
    shippingTaxablePaise: shippingSplit.taxablePaise,
    shippingCgstPaise: shippingSplit.cgstPaise,
    shippingSgstPaise: shippingSplit.sgstPaise,
    shippingIgstPaise: shippingSplit.igstPaise,
    shippingTotalTaxPaise: shippingSplit.totalTaxPaise,
    shippingTotalPaise: shippingSplit.grossPaise,
    totalTaxablePaise,
    totalCgstPaise,
    totalSgstPaise,
    totalIgstPaise,
    totalTaxPaise,
    grandTotalPaise,
    lines,
    taxLines: Array.from(summaryMap.values()),
    configWarnings: warnings,
  };
}
