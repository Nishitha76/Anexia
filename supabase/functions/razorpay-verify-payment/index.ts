import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { buildCorsHeaders, jsonCorsResponse } from '../_shared/cors.ts';
import { ensureInvoicePdfStored } from '../_shared/invoicePdf.ts';
import {
  razorpayApiRequest,
  resolveRazorpayCredentials,
  verifyCheckoutSignature,
} from '../_shared/razorpay.ts';

interface VerifyPaymentRequest {
  orderId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: buildCorsHeaders(req) });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!supabaseUrl || !anonKey || !serviceKey) {
      return jsonCorsResponse(req, { error: 'Server Supabase configuration missing.' }, 500);
    }

    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) {
      return jsonCorsResponse(req, { error: 'Authentication required to verify payment.' }, 401);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const serviceClient = createClient(supabaseUrl, serviceKey);

    const { data: userRes, error: authErr } = await userClient.auth.getUser();
    if (authErr || !userRes.user) {
      return jsonCorsResponse(req, { error: 'Unauthorized customer session.' }, 401);
    }

    const { data: profile } = await serviceClient
      .from('customer_profiles')
      .select('id')
      .eq('auth_user_id', userRes.user.id)
      .single();
    if (!profile) {
      return jsonCorsResponse(req, { error: 'Customer profile not found.' }, 403);
    }

    const body = (await req.json().catch(() => ({}))) as VerifyPaymentRequest;
    if (
      !body.orderId ||
      !body.razorpayOrderId ||
      !body.razorpayPaymentId ||
      !body.razorpaySignature
    ) {
      return jsonCorsResponse(req, { error: 'Missing required Razorpay verification fields.' }, 400);
    }

    const { data: order } = await serviceClient
      .from('orders')
      .select('id, order_number, customer_id, total_paise, total_amount, razorpay_order_id, payment_status')
      .eq('id', body.orderId)
      .eq('customer_id', profile.id)
      .single();

    if (!order) {
      return jsonCorsResponse(req, { error: 'Order does not belong to authenticated customer.' }, 404);
    }

    if (order.razorpay_order_id && order.razorpay_order_id !== body.razorpayOrderId) {
      return jsonCorsResponse(req, { error: 'Razorpay order ID mismatch for this order.' }, 400);
    }

    const creds = await resolveRazorpayCredentials(serviceClient);
    const sigOk = await verifyCheckoutSignature(
      body.razorpayOrderId,
      body.razorpayPaymentId,
      body.razorpaySignature,
      creds.keySecret,
    );
    if (!sigOk) {
      await serviceClient
        .from('orders')
        .update({ payment_status: 'failed', updated_at: new Date().toISOString() })
        .eq('id', order.id)
        .neq('payment_status', 'captured');

      return jsonCorsResponse(req, { error: 'Invalid Razorpay signature; verification rejected.' }, 400);
    }

    // Authoritative server fetch from Razorpay Payments API
    let rzpPayment = await razorpayApiRequest<{
      id: string;
      order_id: string;
      status: string;
      amount: number;
      currency: string;
      method?: string;
    }>({
      path: `/payments/${encodeURIComponent(body.razorpayPaymentId)}`,
      method: 'GET',
      keyId: creds.keyId,
      keySecret: creds.keySecret,
    });

    const expectedPaise =
      Number(order.total_paise) > 0
        ? Number(order.total_paise)
        : Math.round(Number(order.total_amount) * 100);

    if (rzpPayment.order_id !== body.razorpayOrderId) {
      return jsonCorsResponse(req, { error: 'Payment does not belong to expected Razorpay order.' }, 400);
    }
    if (rzpPayment.currency !== 'INR' || Number(rzpPayment.amount) !== expectedPaise) {
      return jsonCorsResponse(req, { error: 'Verified payment amount/currency mismatch.' }, 400);
    }

    if (rzpPayment.status === 'authorized') {
      rzpPayment = await razorpayApiRequest({
        path: `/payments/${encodeURIComponent(body.razorpayPaymentId)}/capture`,
        method: 'POST',
        keyId: creds.keyId,
        keySecret: creds.keySecret,
        body: { amount: expectedPaise, currency: 'INR' },
      });
    }

    if (rzpPayment.status !== 'captured') {
      return jsonCorsResponse(
        req,
        { error: `Payment status is "${rzpPayment.status}", expected "captured".` },
        409,
      );
    }

    const { data: finalized, error: finalizeErr } = await serviceClient.rpc(
      'finalize_verified_payment_capture',
      {
        p_order_id: order.id,
        p_razorpay_order_id: body.razorpayOrderId,
        p_razorpay_payment_id: body.razorpayPaymentId,
        p_signature_verified: true,
        p_method_detail: rzpPayment.method ?? '',
        p_source: 'verify',
      },
    );

    if (finalizeErr) {
      return jsonCorsResponse(req, { error: finalizeErr.message }, 500);
    }

    try {
      await ensureInvoicePdfStored(serviceClient, order.id);
    } catch {
      // Invoice snapshot already committed; PDF will be generated lazily on download if storage failed.
    }

    return jsonCorsResponse(req, {
      verified: true,
      orderId: order.id,
      orderNumber: order.order_number,
      paymentStatus: 'captured',
      invoiceNumber: (finalized as { invoiceNumber?: string } | null)?.invoiceNumber ?? null,
    });
  } catch (err) {
    return jsonCorsResponse(
      req,
      { error: err instanceof Error ? err.message : 'Payment verification failed.' },
      500,
    );
  }
});
