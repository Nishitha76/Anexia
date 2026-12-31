/**
 * Formats an amount in Indian Rupees (INR) from paise or rupee numeric values.
 */
export function formatInr(amountInRupees: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amountInRupees);
}
