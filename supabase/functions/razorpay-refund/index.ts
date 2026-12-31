import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { buildCorsHeaders, jsonCorsResponse } from '../_shared/cors.ts';
import { razorpayApiRequest, resolveRazorpayCredentials } from '../_shared/razorpay.ts';

interface RefundRequestBody {
  orderId: string;
  returnRequestId?: string;
  amountInr: number;
  reason?: string;
}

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

    const [{ data: canReturns }, { data: canOrders }] = await Promise.all([
      userClient.rpc('has_admin_permission', { p_permission: 'returns.manage' }),
      userClient.rpc('has_admin_permission', { p_permission: 'orders.manage' }),
    ]);

    if (canReturns !== true && canOrders !== true) {
      return jsonCorsResponse(
        req,
        { error: 'Forbidden: returns.manage or orders.manage permission required.' },
        403,
      );
    }

    const body = (await req.json().catch(() => ({}))) as RefundRequestBody;
    const amountPaise = Math.round(Number(body.amountInr || 0) * 100);
    if (!body.orderId || !Number.isFinite(amountPaise) || amountPaise <= 0) {
      return jsonCorsResponse(req, { error: 'Valid orderId and positive refund amount are required.' }, 400);
    }

    const { data: order } = await serviceClient
      .from('orders')
      .select('id, order_number, payment_method, payment_status, total_paise, total_amount, razorpay_payment_id')
      .eq('id', body.orderId)
      .single();

    if (!order) {
      return jsonCorsResponse(req, { error: 'Order not found.' }, 404);
    }
    if (order.payment_method !== 'razorpay' || !order.razorpay_payment_id) {
      return jsonCorsResponse(
        req,
        { error: 'Only verified Razorpay online payments can be refunded through Razorpay.' },
        400,
      );
    }
    if (!['captured', 'partially_refunded'].includes(order.payment_status)) {
      return jsonCorsResponse(
        req,
        { error: `Order payment status "${order.payment_status}" is not refundable.` },
        409,
      );
    }

    const { data: paymentRow } = await serviceClient
      .from('payments')
      .select('id')
      .eq('order_id', order.id)
      .single();
    if (!paymentRow) {
      return jsonCorsResponse(req, { error: 'Payment ledger record missing for this order.' }, 404);
    }

    const { data: existingRefunds } = await serviceClient
      .from('payment_refunds')
      .select('amount_paise, status')
      .eq('order_id', order.id)
      .neq('status', 'failed');

    const alreadyRefundedPaise = (existingRefunds ?? []).reduce(
      (sum, r) => sum + Number(r.amount_paise || 0),
      0,
    );
    const maxTotalPaise =
      Number(order.total_paise) > 0
        ? Number(order.total_paise)
        : Math.round(Number(order.total_amount) * 100);

    if (alreadyRefundedPaise + amountPaise > maxTotalPaise) {
      return jsonCorsResponse(
        req,
        {
          error: `Requested refund exceeds remaining refundable balance (₹${((maxTotalPaise - alreadyRefundedPaise) / 100).toFixed(2)}).`,
        },
        400,
      );
    }

    const creds = await resolveRazorpayCredentials(serviceClient);
    const rzpRefund = await razorpayApiRequest<{ id: string; status: string; amount: number }>({
      path: `/payments/${encodeURIComponent(order.razorpay_payment_id)}/refund`,
      method: 'POST',
      keyId: creds.keyId,
      keySecret: creds.keySecret,
      body: {
        amount: amountPaise,
        notes: {
          anexia_order_number: order.order_number,
          return_request_id: body.returnRequestId ?? '',
          reason: body.reason ?? 'Admin refund',
        },
      },
    });

    const mappedStatus = rzpRefund.status === 'processed' ? 'processed' : 'pending';
    await serviceClient.from('payment_refunds').insert({
      order_id: order.id,
      payment_id: paymentRow.id,
      return_request_id: body.returnRequestId ?? null,
      mode: creds.mode,
      razorpay_refund_id: rzpRefund.id,
      razorpay_payment_id: order.razorpay_payment_id,
      amount_paise: amountPaise,
      amount_inr: Number((amountPaise / 100).toFixed(2)),
      status: mappedStatus,
      reason: body.reason ?? '',
      initiated_by: userRes.user.id,
    });

    const isFullRefund = alreadyRefundedPaise + amountPaise >= maxTotalPaise;
    const nextPaymentStatus = isFullRefund ? 'refunded' : 'partially_refunded';
    const nextOrderStatus = isFullRefund ? 'refunded' : 'partially_refunded';

    await serviceClient
      .from('orders')
      .update({
        payment_status: nextPaymentStatus,
        order_status: nextOrderStatus,
        updated_at: new Date().toISOString(),
      })
      .eq('id', order.id);

    await serviceClient
      .from('payments')
      .update({ status: nextPaymentStatus, updated_at: new Date().toISOString() })
      .eq('id', paymentRow.id);

    if (body.returnRequestId) {
      await serviceClient
        .from('return_requests')
        .update({
          approved_refund_amount: Number((amountPaise / 100).toFixed(2)),
          external_refund_status: mappedStatus,
          razorpay_refund_id: rzpRefund.id,
          refunded_at: new Date().toISOString(),
          status: 'closed_internal',
          decided_by: userRes.user.id,
          decided_at: new Date().toISOString(),
        })
        .eq('id', body.returnRequestId);
    }

    await serviceClient.from('audit_logs').insert({
      actor_user_id: userRes.user.id,
      actor_email: userRes.user.email ?? '',
      action: 'payment.refund',
      entity_type: 'order',
      entity_id: order.id,
      summary: `Initiated Razorpay ${creds.mode} refund ${rzpRefund.id} of ₹${(amountPaise / 100).toFixed(2)} for ${order.order_number}`,
    });

    return jsonCorsResponse(req, {
      refundId: rzpRefund.id,
      status: mappedStatus,
      amountInr: Number((amountPaise / 100).toFixed(2)),
      paymentStatus: nextPaymentStatus,
    });
  } catch (err) {
    return jsonCorsResponse(
      req,
      { error: err instanceof Error ? err.message : 'Refund processing failed.' },
      500,
    );
  }
});
