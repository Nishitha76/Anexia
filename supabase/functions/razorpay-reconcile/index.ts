import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { buildCorsHeaders, jsonCorsResponse } from '../_shared/cors.ts';
import { ensureInvoicePdfStored } from '../_shared/invoicePdf.ts';
import { razorpayApiRequest, resolveRazorpayCredentials } from '../_shared/razorpay.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: buildCorsHeaders(req) });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) {
      return jsonCorsResponse(req, { error: 'Missing Authorization token.' }, 401);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const serviceClient = createClient(supabaseUrl, serviceKey);

    const { data: userRes, error: authErr } = await userClient.auth.getUser();
    if (authErr || !userRes.user) {
      return jsonCorsResponse(req, { error: 'Unauthorized caller.' }, 401);
    }

    const [{ data: canOrders }, { data: canSettings }] = await Promise.all([
      userClient.rpc('has_admin_permission', { p_permission: 'orders.manage' }),
      userClient.rpc('has_admin_permission', { p_permission: 'settings.manage' }),
    ]);
    if (canOrders !== true && canSettings !== true) {
      return jsonCorsResponse(req, { error: 'Forbidden: orders.manage or settings.manage required.' }, 403);
    }

    const body = (await req.json().catch(() => ({}))) as {
      action?: string;
      orderId?: string;
    };

    if (body.action === 'verify_credentials') {
      const creds = await resolveRazorpayCredentials(serviceClient);
      await razorpayApiRequest({
        path: '/orders?count=1',
        method: 'GET',
        keyId: creds.keyId,
        keySecret: creds.keySecret,
      });
      return jsonCorsResponse(req, {
        ok: true,
        mode: creds.mode,
        keyId: creds.keyId,
        gatewayEnabled: creds.gatewayEnabled,
        webhookSecretConfigured: Boolean(creds.webhookSecret),
      });
    }

    if (canOrders !== true) {
      return jsonCorsResponse(req, { error: 'Forbidden: orders.manage permission required.' }, 403);
    }

    const orderId = body.orderId;
    if (!orderId) {
      return jsonCorsResponse(req, { error: 'orderId is required.' }, 400);
    }

    const { data: order, error: ordErr } = await serviceClient
      .from('orders')
      .select('id, order_number, total_paise, total_amount, razorpay_order_id, payment_status')
      .eq('id', orderId)
      .single();

    if (ordErr || !order) {
      return jsonCorsResponse(req, { error: 'Order not found.' }, 404);
    }
    if (!order.razorpay_order_id) {
      return jsonCorsResponse(req, { error: 'Order does not have a Razorpay Order ID.' }, 400);
    }

    const creds = await resolveRazorpayCredentials(serviceClient);
    const list = await razorpayApiRequest<{
      items?: Array<{
        id: string;
        status: string;
        amount: number;
        currency: string;
        method?: string;
        error_description?: string;
      }>;
    }>({
      path: `/orders/${encodeURIComponent(order.razorpay_order_id)}/payments`,
      method: 'GET',
      keyId: creds.keyId,
      keySecret: creds.keySecret,
    });

    const items = list.items ?? [];
    const expectedPaise =
      Number(order.total_paise) > 0
        ? Number(order.total_paise)
        : Math.round(Number(order.total_amount) * 100);

    const captured = items.find(
      (p) => p.status === 'captured' && p.currency === 'INR' && Number(p.amount) === expectedPaise,
    );

    if (captured) {
      const { data: finalized, error: finErr } = await serviceClient.rpc(
        'finalize_verified_payment_capture',
        {
          p_order_id: order.id,
          p_razorpay_order_id: order.razorpay_order_id,
          p_razorpay_payment_id: captured.id,
          p_signature_verified: true,
          p_method_detail: captured.method ?? '',
          p_source: `admin_reconcile:${userRes.user.email}`,
        },
      );
      if (finErr) return jsonCorsResponse(req, { error: finErr.message }, 500);

      try {
        await ensureInvoicePdfStored(serviceClient, order.id);
      } catch {
        // Invoice snapshot persisted
      }

      return jsonCorsResponse(req, {
        reconciledStatus: 'captured',
        razorpayPaymentId: captured.id,
        invoiceNumber: (finalized as { invoiceNumber?: string } | null)?.invoiceNumber ?? null,
      });
    }

    const latestFailed = items.find((p) => p.status === 'failed');
    if (latestFailed && order.payment_status !== 'captured') {
      await serviceClient
        .from('orders')
        .update({ payment_status: 'failed', updated_at: new Date().toISOString() })
        .eq('id', order.id);
    }

    return jsonCorsResponse(req, {
      reconciledStatus: items[0]?.status ?? 'no_payments_found',
      paymentCount: items.length,
    });
  } catch (err) {
    return jsonCorsResponse(
      req,
      { error: err instanceof Error ? err.message : 'Reconciliation failed.' },
      500,
    );
  }
});
