import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import {
  hmacSha256Hex,
  resolveRazorpayCredentials,
  verifyWebhookSignature,
} from '../_shared/razorpay.ts';
import { ensureInvoicePdfStored } from '../_shared/invoicePdf.ts';

interface WebhookPayload {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        method?: string;
        error_code?: string;
        error_description?: string;
        notes?: Record<string, string>;
      };
    };
    refund?: {
      entity?: {
        id?: string;
        payment_id?: string;
        amount?: number;
        status?: string;
      };
    };
  };
}

function jsonWebhookResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return jsonWebhookResponse({ error: 'Method not allowed.' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!supabaseUrl || !serviceKey) {
      return jsonWebhookResponse({ error: 'Server configuration missing.' }, 500);
    }

    const rawBody = await req.text();
    const signatureHeader = req.headers.get('x-razorpay-signature') ?? '';
    const serviceClient = createClient(supabaseUrl, serviceKey);

    const creds = await resolveRazorpayCredentials(serviceClient);
    if (!creds.webhookSecret) {
      return jsonWebhookResponse({ error: 'Webhook secret not configured on server.' }, 500);
    }

    const sigValid = await verifyWebhookSignature(rawBody, signatureHeader, creds.webhookSecret);
    if (!sigValid) {
      return jsonWebhookResponse({ error: 'Invalid webhook signature.' }, 401);
    }

    const eventHeaderId = req.headers.get('x-razorpay-event-id') ?? '';
    const fallbackEventId = `hash_${await hmacSha256Hex('anexia-webhook', rawBody)}`;
    const eventId = eventHeaderId.trim() || fallbackEventId;

    const payload = JSON.parse(rawBody) as WebhookPayload;
    const eventType = payload.event ?? 'unknown';
    const paymentEntity = payload.payload?.payment?.entity;
    const refundEntity = payload.payload?.refund?.entity;

    // Deduplicate on event_id unique index
    const { data: insertedEvent, error: insertErr } = await serviceClient
      .from('payment_webhook_events')
      .insert({
        event_id: eventId,
        event_type: eventType,
        razorpay_order_id: paymentEntity?.order_id ?? null,
        razorpay_payment_id: paymentEntity?.id ?? refundEntity?.payment_id ?? null,
        razorpay_refund_id: refundEntity?.id ?? null,
        signature_verified: true,
        processing_status: 'received',
        payload_json: payload,
      })
      .select('id')
      .single();

    if (insertErr) {
      if (insertErr.code === '23505') {
        return jsonWebhookResponse({ ok: true, deduplicated: true, eventId });
      }
      return jsonWebhookResponse({ error: insertErr.message }, 500);
    }

    const webhookRowId = insertedEvent.id;
    let status: 'processed' | 'ignored' | 'failed' = 'ignored';
    let note = `Unhandled event type ${eventType}`;

    if ((eventType === 'payment.captured' || eventType === 'order.paid') && paymentEntity?.order_id) {
      const { data: order } = await serviceClient
        .from('orders')
        .select('id, total_paise, total_amount, payment_status')
        .eq('razorpay_order_id', paymentEntity.order_id)
        .single();

      if (!order) {
        status = 'ignored';
        note = `No ANEXIA order matched razorpay_order_id=${paymentEntity.order_id}`;
      } else {
        const expectedPaise =
          Number(order.total_paise) > 0
            ? Number(order.total_paise)
            : Math.round(Number(order.total_amount) * 100);

        if (
          paymentEntity.currency !== 'INR' ||
          Number(paymentEntity.amount ?? 0) !== expectedPaise
        ) {
          status = 'failed';
          note = `Amount/currency mismatch: received ${paymentEntity.amount} ${paymentEntity.currency}, expected ${expectedPaise} INR.`;
        } else {
          const { error: finErr } = await serviceClient.rpc('finalize_verified_payment_capture', {
            p_order_id: order.id,
            p_razorpay_order_id: paymentEntity.order_id,
            p_razorpay_payment_id: paymentEntity.id ?? '',
            p_signature_verified: true,
            p_method_detail: paymentEntity.method ?? '',
            p_source: `webhook:${eventType}`,
          });

          if (finErr) {
            status = 'failed';
            note = finErr.message;
          } else {
            try {
              await ensureInvoicePdfStored(serviceClient, order.id);
            } catch {
              // Non-fatal: invoice snapshot is already persisted
            }
            status = 'processed';
            note = `Captured payment ${paymentEntity.id} verified via webhook.`;
          }
        }
      }
    } else if (eventType === 'payment.failed' && paymentEntity?.order_id) {
      const { data: order } = await serviceClient
        .from('orders')
        .select('id, payment_status')
        .eq('razorpay_order_id', paymentEntity.order_id)
        .single();

      if (order && order.payment_status !== 'captured') {
        await serviceClient
          .from('orders')
          .update({
            payment_status: 'failed',
            order_status: 'payment_failed',
            updated_at: new Date().toISOString(),
          })
          .eq('id', order.id);

        await serviceClient
          .from('payments')
          .update({
            status: 'failed',
            failure_code: paymentEntity.error_code ?? '',
            failure_description: paymentEntity.error_description ?? '',
            updated_at: new Date().toISOString(),
          })
          .eq('order_id', order.id);

        status = 'processed';
        note = `Recorded payment failure for ${paymentEntity.order_id}.`;
      } else {
        status = 'ignored';
        note = 'Order already captured or not found.';
      }
    } else if ((eventType === 'refund.processed' || eventType === 'refund.failed') && refundEntity?.id) {
      const nextRefundStatus = eventType === 'refund.processed' ? 'processed' : 'failed';
      await serviceClient
        .from('payment_refunds')
        .update({ status: nextRefundStatus, updated_at: new Date().toISOString() })
        .eq('razorpay_refund_id', refundEntity.id);
      status = 'processed';
      note = `Updated refund ${refundEntity.id} to ${nextRefundStatus}.`;
    }

    await serviceClient
      .from('payment_webhook_events')
      .update({
        processing_status: status,
        processing_note: note,
        processed_at: new Date().toISOString(),
      })
      .eq('id', webhookRowId);

    return jsonWebhookResponse({ ok: true, eventId, status, note });
  } catch (err) {
    return jsonWebhookResponse(
      { error: err instanceof Error ? err.message : 'Webhook handling failed.' },
      500,
    );
  }
});
