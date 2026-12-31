import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { buildCorsHeaders, jsonCorsResponse } from '../_shared/cors.ts';
import { ensureInvoicePdfStored } from '../_shared/invoicePdf.ts';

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
      return jsonCorsResponse(req, { error: 'Authentication required to download invoice.' }, 401);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const serviceClient = createClient(supabaseUrl, serviceKey);

    const { data: userRes, error: authErr } = await userClient.auth.getUser();
    if (authErr || !userRes.user) {
      return jsonCorsResponse(req, { error: 'Unauthorized session.' }, 401);
    }

    const { orderId, orderNumber } = (await req.json().catch(() => ({}))) as {
      orderId?: string;
      orderNumber?: string;
    };
    if (!orderId && !orderNumber) {
      return jsonCorsResponse(req, { error: 'orderId or orderNumber is required.' }, 400);
    }

    let orderQuery = serviceClient
      .from('orders')
      .select('id, order_number, customer_id, payment_status');
    orderQuery = orderId
      ? orderQuery.eq('id', orderId)
      : orderQuery.eq('order_number', orderNumber!);

    const { data: order, error: ordErr } = await orderQuery.single();
    if (ordErr || !order) {
      return jsonCorsResponse(req, { error: 'Order not found.' }, 404);
    }

    // Authorize: either owning customer OR admin with orders.view / tax.manage
    const [{ data: profile }, { data: canOrders }, { data: canTax }] = await Promise.all([
      serviceClient
        .from('customer_profiles')
        .select('id')
        .eq('auth_user_id', userRes.user.id)
        .maybeSingle(),
      userClient.rpc('has_admin_permission', { p_permission: 'orders.view' }),
      userClient.rpc('has_admin_permission', { p_permission: 'tax.manage' }),
    ]);

    const isOwner = Boolean(profile?.id && order.customer_id === profile.id);
    const isAdmin = canOrders === true || canTax === true;
    if (!isOwner && !isAdmin) {
      return jsonCorsResponse(req, { error: 'Forbidden: you do not have access to this invoice.' }, 403);
    }

    const stored = await ensureInvoicePdfStored(serviceClient, order.id);
    const { data: signed, error: signErr } = await serviceClient.storage
      .from(stored.storageBucket)
      .createSignedUrl(stored.storagePath, 300, {
        download: `${stored.invoiceNumber}.pdf`,
      });

    if (signErr || !signed?.signedUrl) {
      return jsonCorsResponse(
        req,
        { error: signErr?.message || 'Unable to sign invoice PDF URL.' },
        500,
      );
    }

    return jsonCorsResponse(req, {
      signedUrl: signed.signedUrl,
      invoiceNumber: stored.invoiceNumber,
      expiresInSeconds: 300,
    });
  } catch (err) {
    return jsonCorsResponse(
      req,
      { error: err instanceof Error ? err.message : 'Unable to generate invoice URL.' },
      500,
    );
  }
});
