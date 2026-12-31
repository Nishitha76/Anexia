import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { buildCorsHeaders, jsonCorsResponse } from '../_shared/cors.ts';
import { razorpayApiRequest, resolveRazorpayCredentials } from '../_shared/razorpay.ts';

interface CreateOrderRequest {
  orderId?: string;
  addressId?: string;
  couponCode?: string;
  idempotencyKey?: string;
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
      return jsonCorsResponse(req, { error: 'Authentication required before checkout payment.' }, 401);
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
      .select('id, email, full_name, phone')
      .eq('auth_user_id', userRes.user.id)
      .single();
    if (!profile) {
      return jsonCorsResponse(req, { error: 'Customer profile not found.' }, 403);
    }

    const body = (await req.json().catch(() => ({}))) as CreateOrderRequest;
    const creds = await resolveRazorpayCredentials(serviceClient, { requireEnabled: true });

    let orderRow: {
      id: string;
      order_number: string;
      total_paise: number;
      total_amount: number;
      payment_status: string;
      razorpay_order_id: string | null;
      customer_id: string;
    } | null = null;

    if (body.orderId) {
      const { data: existing, error: ordErr } = await serviceClient
        .from('orders')
        .select('id, order_number, total_paise, total_amount, payment_status, razorpay_order_id, customer_id')
        .eq('id', body.orderId)
        .eq('customer_id', profile.id)
        .single();
      if (ordErr || !existing) {
        return jsonCorsResponse(req, { error: 'Order not found for this customer account.' }, 404);
      }
      if (existing.payment_status === 'captured') {
        return jsonCorsResponse(req, { error: 'This order is already paid and captured.' }, 409);
      }
      orderRow = existing;
    } else {
      if (!body.addressId) {
        return jsonCorsResponse(req, { error: 'Delivery addressId is required.' }, 400);
      }
      const { data: created, error: rpcErr } = await userClient.rpc(
        'create_checkout_order_for_payment',
        {
          p_address_id: body.addressId,
          p_coupon_code: body.couponCode?.trim() || null,
          p_idempotency_key: body.idempotencyKey?.trim() || null,
        },
      );
      if (rpcErr || !created) {
        return jsonCorsResponse(req, { error: rpcErr?.message || 'Failed to prepare order.' }, 400);
      }
      const createdId = (created as { orderId: string }).orderId;
      const { data: fetched } = await serviceClient
        .from('orders')
        .select('id, order_number, total_paise, total_amount, payment_status, razorpay_order_id, customer_id')
        .eq('id', createdId)
        .single();
      orderRow = fetched;
    }

    if (!orderRow) {
      return jsonCorsResponse(req, { error: 'Unable to load created order.' }, 500);
    }

    const totalPaise =
      Number(orderRow.total_paise) > 0
        ? Number(orderRow.total_paise)
        : Math.round(Number(orderRow.total_amount) * 100);
    if (totalPaise < 100) {
      return jsonCorsResponse(req, { error: 'Order payable amount must be at least ₹1.00.' }, 400);
    }

    let rzpOrderId = orderRow.razorpay_order_id || '';
    if (!rzpOrderId || orderRow.payment_status === 'failed' || orderRow.payment_status === 'cancelled') {
      try {
        const rzpOrder = await razorpayApiRequest<{ id: string; amount: number; currency: string }>({
          path: '/orders',
          method: 'POST',
          keyId: creds.keyId,
          keySecret: creds.keySecret,
          body: {
            amount: totalPaise,
            currency: 'INR',
            receipt: orderRow.order_number,
            notes: {
              anexia_order_id: orderRow.id,
              anexia_order_number: orderRow.order_number,
              mode: creds.mode,
            },
          },
        });
        rzpOrderId = rzpOrder.id;
      } catch (rzpErr) {
        const reason = rzpErr instanceof Error ? rzpErr.message : 'Razorpay order API rejected request.';
        await serviceClient
          .from('orders')
          .update({
            payment_status: 'failed',
            order_status: 'payment_failed',
            updated_at: new Date().toISOString(),
          })
          .eq('id', orderRow.id)
          .neq('payment_status', 'captured');

        const { data: activeRes } = await serviceClient
          .from('payment_stock_reservations')
          .select('id, variant_id, location_id, quantity')
          .eq('order_id', orderRow.id)
          .eq('status', 'active');

        for (const resRow of activeRes ?? []) {
          await serviceClient
            .from('payment_stock_reservations')
            .update({ status: 'released', updated_at: new Date().toISOString() })
            .eq('id', resRow.id);

          const { data: stockRow } = await serviceClient
            .from('inventory_stock')
            .select('id, quantity_reserved')
            .eq('variant_id', resRow.variant_id)
            .eq('location_id', resRow.location_id)
            .maybeSingle();
          if (stockRow) {
            await serviceClient
              .from('inventory_stock')
              .update({
                quantity_reserved: Math.max(0, Number(stockRow.quantity_reserved) - Number(resRow.quantity)),
                updated_at: new Date().toISOString(),
              })
              .eq('id', stockRow.id);
          }
        }

        return jsonCorsResponse(
          req,
          { error: `Razorpay Gateway Error: ${reason}` },
          502,
        );
      }
    }

    await serviceClient
      .from('orders')
      .update({
        razorpay_order_id: rzpOrderId,
        payment_status: 'created',
        updated_at: new Date().toISOString(),
      })
      .eq('id', orderRow.id);

    const { data: paymentRow } = await serviceClient
      .from('payments')
      .upsert(
        {
          order_id: orderRow.id,
          customer_id: profile.id,
          provider: 'razorpay',
          mode: creds.mode,
          status: 'created',
          currency: 'INR',
          amount_paise: totalPaise,
          amount_inr: Number((totalPaise / 100).toFixed(2)),
          razorpay_order_id: rzpOrderId,
          idempotency_key: body.idempotencyKey?.trim() || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'order_id' },
      )
      .select('id')
      .single();

    if (paymentRow?.id) {
      const { count } = await serviceClient
        .from('payment_attempts')
        .select('id', { count: 'exact', head: true })
        .eq('payment_id', paymentRow.id);

      await serviceClient.from('payment_attempts').insert({
        payment_id: paymentRow.id,
        order_id: orderRow.id,
        attempt_number: (count ?? 0) + 1,
        razorpay_order_id: rzpOrderId,
        status: 'created',
        amount_paise: totalPaise,
        raw_safe_metadata: { mode: creds.mode },
      });
    }

    return jsonCorsResponse(req, {
      orderId: orderRow.id,
      orderNumber: orderRow.order_number,
      razorpayOrderId: rzpOrderId,
      keyId: creds.keyId,
      mode: creds.mode,
      amountPaise: totalPaise,
      currency: 'INR',
      prefill: {
        name: profile.full_name,
        email: profile.email,
        contact: profile.phone,
      },
    });
  } catch (err) {
    return jsonCorsResponse(
      req,
      { error: err instanceof Error ? err.message : 'Unable to initiate Razorpay payment.' },
      500,
    );
  }
});
