import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

export interface RazorpayRuntimeCredentials {
  mode: 'test' | 'live';
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  gatewayEnabled: boolean;
}

const textEncoder = new TextEncoder();

function cleanSecretEnv(name: string): string {
  const raw = Deno.env.get(name) ?? '';
  return raw.trim().replace(/^['"]|['"]$/g, '');
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  const cleanA = a.trim().toLowerCase();
  const cleanB = b.trim().toLowerCase();
  if (cleanA.length === 0 || cleanA.length !== cleanB.length) return false;
  let diff = 0;
  for (let i = 0; i < cleanA.length; i += 1) {
    diff |= cleanA.charCodeAt(i) ^ cleanB.charCodeAt(i);
  }
  return diff === 0;
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, textEncoder.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyCheckoutSignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  signature: string,
  keySecret: string,
): Promise<boolean> {
  if (!razorpayOrderId || !razorpayPaymentId || !signature || !keySecret) return false;
  const expected = await hmacSha256Hex(keySecret, `${razorpayOrderId}|${razorpayPaymentId}`);
  return timingSafeEqualHex(expected, signature);
}

export async function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  webhookSecret: string,
): Promise<boolean> {
  if (!rawBody || !signatureHeader || !webhookSecret) return false;
  const expected = await hmacSha256Hex(webhookSecret, rawBody);
  return timingSafeEqualHex(expected, signatureHeader);
}

export async function resolveRazorpayCredentials(
  serviceClient: ReturnType<typeof createClient>,
  options: { requireEnabled?: boolean } = {},
): Promise<RazorpayRuntimeCredentials> {
  const { data: cfg, error } = await serviceClient
    .from('payment_gateway_settings')
    .select('*')
    .eq('id', 1)
    .single();

  if (error || !cfg) {
    throw new Error('Payment gateway settings row is missing. Apply Phase 4 SQL migration first.');
  }

  const mode = cfg.gateway_mode === 'live' ? 'live' : 'test';
  if (mode === 'live' && cfg.live_mode_approved !== true) {
    throw new Error('Live payment mode cannot run without explicit live_mode_approved flag.');
  }
  if (options.requireEnabled && cfg.gateway_enabled !== true) {
    throw new Error('Online Razorpay payments are currently disabled in Admin Payment Settings.');
  }

  const dbKeyId =
    (mode === 'live' ? cfg.razorpay_live_key_id : cfg.razorpay_test_key_id)?.trim() ?? '';

  const envKeyId =
    mode === 'live'
      ? cleanSecretEnv('RAZORPAY_LIVE_KEY_ID') || cleanSecretEnv('RAZORPAY_KEY_ID')
      : cleanSecretEnv('RAZORPAY_TEST_KEY_ID') || cleanSecretEnv('RAZORPAY_KEY_ID');

  const keyId = envKeyId || dbKeyId;

  const keySecret =
    mode === 'live'
      ? cleanSecretEnv('RAZORPAY_LIVE_KEY_SECRET') || cleanSecretEnv('RAZORPAY_KEY_SECRET')
      : cleanSecretEnv('RAZORPAY_TEST_KEY_SECRET') || cleanSecretEnv('RAZORPAY_KEY_SECRET');

  const webhookSecret =
    mode === 'live'
      ? cleanSecretEnv('RAZORPAY_LIVE_WEBHOOK_SECRET') || cleanSecretEnv('RAZORPAY_WEBHOOK_SECRET')
      : cleanSecretEnv('RAZORPAY_TEST_WEBHOOK_SECRET') || cleanSecretEnv('RAZORPAY_WEBHOOK_SECRET');

  if (!keyId || !keySecret) {
    throw new Error(
      `Razorpay ${mode.toUpperCase()} API credentials are not configured in Edge Function secrets.`,
    );
  }
  if (dbKeyId && envKeyId && dbKeyId !== envKeyId) {
    throw new Error(
      `Razorpay Key ID mismatch: Admin Settings has "${dbKeyId}" while Edge Function secret RAZORPAY_KEY_ID has "${envKeyId}". Update both to the same active ${mode.toUpperCase()} Key ID and Key Secret.`,
    );
  }

  return {
    mode,
    keyId,
    keySecret,
    webhookSecret,
    gatewayEnabled: Boolean(cfg.gateway_enabled),
  };
}

export async function razorpayApiRequest<T>(params: {
  path: string;
  method?: 'GET' | 'POST';
  body?: unknown;
  keyId: string;
  keySecret: string;
  timeoutMs?: number;
}): Promise<T> {
  const authToken = btoa(`${params.keyId}:${params.keySecret}`);
  const response = await fetch(`https://api.razorpay.com/v1${params.path}`, {
    method: params.method ?? 'GET',
    headers: {
      Authorization: `Basic ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: params.body !== undefined ? JSON.stringify(params.body) : undefined,
    signal: AbortSignal.timeout(params.timeoutMs ?? 15000),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    error?: { description?: string; reason?: string; code?: string };
  };

  if (!response.ok) {
    const reason =
      payload.error?.description ||
      payload.error?.reason ||
      payload.error?.code ||
      `Razorpay API HTTP ${response.status}`;
    throw new Error(reason);
  }

  return payload as T;
}
