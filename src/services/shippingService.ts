/**
 * Provider-neutral shipping integration boundary (India-wide).
 * Actual courier/aggregator calls will run in trusted Supabase Edge Functions in Phase 5.
 */
export interface ShippingRateQuote {
  serviceable: boolean;
  providerName: string | null;
  estimatedChargeInr: number | null;
  estimatedDays: string | null;
  codEligible: boolean | null;
}

export interface ShippingAdapter {
  checkServiceability(pincode: string, weightGrams: number): Promise<ShippingRateQuote>;
}

export const unconfiguredShippingAdapter: ShippingAdapter = {
  async checkServiceability(_pincode: string, _weightGrams: number): Promise<ShippingRateQuote> {
    return {
      serviceable: false,
      providerName: null,
      estimatedChargeInr: null,
      estimatedDays: null,
      codEligible: null,
    };
  },
};
