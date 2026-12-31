import { placeStandaloneCodOrder } from '@/lib/standaloneAccountStore';
import { supabase } from '@/lib/supabase';

export interface PaymentGatewayStatus {
  primaryGateway: 'razorpay';
  configured: boolean;
  codEnabled: boolean;
  reason: string;
}

export interface PublicPaymentConfig {
  provider: 'razorpay';
  gatewayEnabled: boolean;
  gatewayMode: 'test' | 'live';
  razorpayConfigured: boolean;
  publicKeyId: string;
  currency: string;
  captureMode: string;
  codEnabled: boolean;
  codMinOrderInr: number;
  codMaxOrderInr: number | null;
  codFeeInr: number;
}

export interface RazorpayOrderSession {
  orderId: string;
  orderNumber: string;
  razorpayOrderId: string;
  keyId: string;
  mode: 'test' | 'live';
  amountPaise: number;
  currency: string;
  prefill: {
    name: string;
    email: string;
    contact: string;
  };
}

export interface RazorpayCheckoutSuccess {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayWindowInstance {
  open: () => void;
  on: (
    event: string,
    handler: (payload: { error?: { description?: string; reason?: string } }) => void,
  ) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayWindowInstance;
  }
}

const DEFAULT_PUBLIC_CONFIG: PublicPaymentConfig = {
  provider: 'razorpay',
  gatewayEnabled: false,
  gatewayMode: 'test',
  razorpayConfigured: false,
  publicKeyId: '',
  currency: 'INR',
  captureMode: 'automatic',
  codEnabled: false,
  codMinOrderInr: 0,
  codMaxOrderInr: null,
  codFeeInr: 0,
};

async function extractInvokeError(error: unknown, fallback: string): Promise<string> {
  if (error && typeof error === 'object' && 'context' in error) {
    const ctx = (error as { context?: unknown }).context;
    if (ctx instanceof Response) {
      try {
        const parsed = (await ctx.clone().json()) as { error?: string; message?: string };
        if (parsed?.error) return parsed.error;
        if (parsed?.message) return parsed.message;
      } catch {
        // Fallback to text or standard message
      }
    }
  }
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * Synchronous baseline payment boundary report used before Supabase runtime config is fetched.
 */
export function getPaymentGatewayStatus(): PaymentGatewayStatus {
  return {
    primaryGateway: 'razorpay',
    configured: false,
    codEnabled: false,
    reason: 'Fetch live gateway state via getPublicPaymentConfig() using Supabase RPC.',
  };
}

export async function getPublicPaymentConfig(): Promise<PublicPaymentConfig> {
  if (!supabase) {
    return {
      ...DEFAULT_PUBLIC_CONFIG,
      codEnabled: true,
    };
  }
  const { data, error } = await supabase.rpc('get_public_payment_config');
  if (error || !data) {
    return DEFAULT_PUBLIC_CONFIG;
  }
  const parsed = data as Partial<PublicPaymentConfig>;
  return {
    ...DEFAULT_PUBLIC_CONFIG,
    ...parsed,
  };
}

export async function loadRazorpayCheckoutScript(): Promise<void> {
  if (typeof window === 'undefined') {
    throw new Error('Razorpay Checkout can only open inside a browser.');
  }
  if (window.Razorpay) return;

  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Failed to load Razorpay Checkout SDK.')),
        {
          once: true,
        },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error('Unable to load Razorpay Checkout SDK. Check network/CSP.'));
    document.head.appendChild(script);
  });
}

export async function createRazorpayOrderSession(params: {
  orderId?: string;
  addressId?: string;
  couponCode?: string;
  idempotencyKey?: string;
}): Promise<RazorpayOrderSession> {
  if (!supabase) throw new Error('Supabase client is not configured.');
  const { data, error } = await supabase.functions.invoke('razorpay-create-order', {
    body: params,
  });
  if (error) {
    throw new Error(await extractInvokeError(error, 'Failed to create Razorpay payment order.'));
  }
  const payload = data as (RazorpayOrderSession & { error?: string }) | null;
  if (!payload || payload.error) {
    throw new Error(payload?.error || 'Invalid response from Razorpay order service.');
  }
  return payload;
}

export async function verifyRazorpayPayment(params: {
  orderId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): Promise<{
  verified: boolean;
  orderId: string;
  orderNumber: string;
  invoiceNumber: string | null;
}> {
  if (!supabase) throw new Error('Supabase client is not configured.');
  const { data, error } = await supabase.functions.invoke('razorpay-verify-payment', {
    body: params,
  });
  if (error) {
    throw new Error(await extractInvokeError(error, 'Payment verification request failed.'));
  }
  const payload = data as {
    error?: string;
    verified?: boolean;
    orderId?: string;
    orderNumber?: string;
    invoiceNumber?: string | null;
  } | null;
  if (!payload || payload.error || !payload.verified) {
    throw new Error(payload?.error || 'Payment could not be verified.');
  }
  return {
    verified: true,
    orderId: payload.orderId ?? params.orderId,
    orderNumber: payload.orderNumber ?? '',
    invoiceNumber: payload.invoiceNumber ?? null,
  };
}

export async function placeCodOrder(params: {
  addressId: string;
  couponCode?: string;
  idempotencyKey?: string;
}): Promise<{
  orderId: string;
  orderNumber: string;
  totalAmount: number;
  invoiceNumber: string | null;
}> {
  if (!supabase) {
    return placeStandaloneCodOrder(params);
  }
  const { data, error } = await supabase.rpc('create_cod_order', {
    p_address_id: params.addressId,
    p_coupon_code: params.couponCode?.trim() || null,
    p_idempotency_key: params.idempotencyKey ?? null,
  });
  if (error || !data) {
    throw new Error(error?.message || 'Unable to place COD order.');
  }
  return data as {
    orderId: string;
    orderNumber: string;
    totalAmount: number;
    invoiceNumber: string | null;
  };
}

export async function openRazorpayStandardCheckout(
  session: RazorpayOrderSession,
): Promise<RazorpayCheckoutSuccess> {
  await loadRazorpayCheckoutScript();
  const RazorpayCtor = window.Razorpay;
  if (!RazorpayCtor) {
    throw new Error('Razorpay SDK unavailable after loading.');
  }

  return await new Promise<RazorpayCheckoutSuccess>((resolve, reject) => {
    let settled = false;
    const instance = new RazorpayCtor({
      key: session.keyId,
      amount: session.amountPaise,
      currency: session.currency,
      name: 'ANEXIA',
      description: `Order ${session.orderNumber}${session.mode === 'test' ? ' (Test Mode)' : ''}`,
      order_id: session.razorpayOrderId,
      prefill: session.prefill,
      theme: { color: '#18181b' },
      handler: (response: RazorpayCheckoutSuccess) => {
        settled = true;
        resolve(response);
      },
      modal: {
        ondismiss: () => {
          if (!settled) {
            settled = true;
            reject(
              new Error(
                'Payment window closed before completion. You can retry payment from your order details.',
              ),
            );
          }
        },
      },
    });

    instance.on('payment.failed', (failure) => {
      if (!settled) {
        settled = true;
        reject(
          new Error(
            failure.error?.description ||
              failure.error?.reason ||
              'Payment failed. You can retry from your order page.',
          ),
        );
      }
    });

    instance.open();
  });
}

export async function downloadPrivateOrderInvoice(params: {
  orderId?: string;
  orderNumber?: string;
}): Promise<{ signedUrl: string; invoiceNumber: string }> {
  if (!supabase) throw new Error('Supabase client is not configured.');
  const { data, error } = await supabase.functions.invoke('invoice-generate-url', {
    body: params,
  });
  if (error) {
    throw new Error(
      await extractInvokeError(error, 'Unable to generate private invoice download link.'),
    );
  }
  const payload = data as { signedUrl?: string; invoiceNumber?: string; error?: string } | null;
  if (!payload?.signedUrl) {
    throw new Error(payload?.error || 'Invoice download URL unavailable.');
  }
  return {
    signedUrl: payload.signedUrl,
    invoiceNumber: payload.invoiceNumber ?? 'invoice',
  };
}
