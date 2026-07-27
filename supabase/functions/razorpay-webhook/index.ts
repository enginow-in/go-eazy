import { serve } from "https://deno.land/std@0.177.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0'

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

// ── TIMING-SAFE HMAC VERIFICATION ─────────────────────────────────────────────
async function verifyWebhookSignature(body: string, secret: string, signature: string): Promise<boolean> {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(body))
  const computed = Array.from(new Uint8Array(mac))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')

  // Timing-safe comparison
  if (computed.length !== signature.length) return false
  const a = new TextEncoder().encode(computed)
  const b = new TextEncoder().encode(signature)
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

// ── MAIN HANDLER ──────────────────────────────────────────────────────────────
serve(async (req) => {
  // Razorpay webhooks are always POST — reject everything else
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 })
  }

  try {
    // 1. Verify Razorpay signature FIRST — before parsing body
    const signature = req.headers.get('x-razorpay-signature')
    if (!signature) {
      console.error('Webhook: missing x-razorpay-signature header')
      return new Response('Unauthorized', { status: 401 })
    }

    const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET')
    if (!webhookSecret) {
      console.error('Webhook: RAZORPAY_WEBHOOK_SECRET not configured')
      return new Response('Server misconfiguration', { status: 500 })
    }

    const bodyText = await req.text()
    if (!bodyText) {
      return new Response('Empty body', { status: 400 })
    }

    const isValid = await verifyWebhookSignature(bodyText, webhookSecret, signature)
    if (!isValid) {
      console.error('Webhook: Invalid HMAC signature — possible spoofed request')
      return new Response('Invalid Signature', { status: 403 })
    }

    // 2. Parse verified payload
    let payload: any
    try {
      payload = JSON.parse(bodyText)
    } catch {
      return new Response('Invalid JSON payload', { status: 400 })
    }

    const event = payload.event
    console.log(`Webhook received event: ${event}`)

    // 3. Only handle successful payment events
    if (event !== 'order.paid' && event !== 'payment.captured') {
      // Acknowledge other events without doing anything
      return new Response('OK', { status: 200 })
    }

    // 4. Extract and validate payment details from the webhook payload
    const paymentEntity = payload?.payload?.payment?.entity
    const orderEntity   = payload?.payload?.order?.entity

    const notes     = paymentEntity?.notes || orderEntity?.notes || {}
    const userId    = notes?.user_id
    const propertyId = notes?.property_id

    // 5. Validate UUIDs from notes — reject garbage/forged data
    if (!userId || !UUID_REGEX.test(userId)) {
      console.error('Webhook: invalid or missing user_id in notes:', userId)
      return new Response('OK', { status: 200 }) // Still return 200 so Razorpay stops retrying
    }

    if (!propertyId || !UUID_REGEX.test(propertyId)) {
      console.error('Webhook: invalid or missing property_id in notes:', propertyId)
      return new Response('OK', { status: 200 })
    }

    // 6. Verify payment amount and currency (prevent tampered webhooks)
    if (event === 'payment.captured') {
      const amount   = paymentEntity?.amount
      const currency = paymentEntity?.currency
      const status   = paymentEntity?.status

      if (amount !== 900) {
        console.error(`Webhook: unexpected amount ${amount}, expected 900`)
        return new Response('OK', { status: 200 })
      }

      if (currency !== 'INR') {
        console.error(`Webhook: unexpected currency ${currency}`)
        return new Response('OK', { status: 200 })
      }

      if (status !== 'captured') {
        console.error(`Webhook: payment not captured, status: ${status}`)
        return new Response('OK', { status: 200 })
      }
    }

    // 7. All checks passed — record the money, then grant the unlock
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { persistSession: false } }
    )

    // The webhook is the safety net for the case the client never came back
    // (network dropped after the UPI debit). It has to record the payment for
    // exactly the same reason the client path does — otherwise a payment that
    // only ever arrives here leaves no financial trace at all.
    const razorpayPaymentId = paymentEntity?.id ?? null
    const razorpayOrderId   = orderEntity?.id ?? paymentEntity?.order_id ?? null
    const amountPaise       = paymentEntity?.amount ?? orderEntity?.amount ?? null

    let paymentRowId: string | null = null

    if (razorpayPaymentId && razorpayOrderId && amountPaise) {
      const { data: property } = await supabaseAdmin
        .from('properties')
        .select('title')
        .eq('id', propertyId)
        .maybeSingle()

      const { data: ledgerRow, error: ledgerError } = await supabaseAdmin
        .from('payments')
        .insert({
          user_id: userId,
          purpose: 'property_unlock',
          property_id: propertyId,
          property_title: property?.title ?? null,
          razorpay_order_id: razorpayOrderId,
          razorpay_payment_id: razorpayPaymentId,
          amount_paise: amountPaise,
          currency: paymentEntity?.currency ?? 'INR',
          status: 'captured',
          source: 'webhook',
        })
        .select('id')
        .single()

      if (ledgerError && ledgerError.code !== '23505') {
        // Not a duplicate — something is genuinely wrong. Return non-200 so
        // Razorpay retries rather than dropping a payment on the floor.
        console.error('Webhook: ledger write failed:', ledgerError)
        return new Response('Database Error', { status: 500 })
      }

      if (ledgerError?.code === '23505') {
        // The client callback already recorded this payment. Reuse its row.
        const { data: existing } = await supabaseAdmin
          .from('payments')
          .select('id')
          .eq('razorpay_payment_id', razorpayPaymentId)
          .maybeSingle()
        paymentRowId = existing?.id ?? null
      } else {
        paymentRowId = ledgerRow?.id ?? null
      }
    } else {
      console.warn('Webhook: payment identifiers missing from payload, unlock will be untraceable')
    }

    const { error } = await supabaseAdmin
      .from('unlocked_properties')
      .upsert(
        {
          user_id: userId,
          property_id: propertyId,
          payment_id: paymentRowId,
          created_at: new Date().toISOString(),
        },
        { onConflict: 'user_id, property_id' }
      )

    if (error) {
      console.error('Webhook: DB upsert failed:', error)
      if (razorpayPaymentId) {
        await supabaseAdmin
          .from('payments')
          .update({ status: 'fulfillment_failed', failure_reason: error.message })
          .eq('razorpay_payment_id', razorpayPaymentId)
      }
      return new Response('Database Error', { status: 500 })
    }

    if (razorpayPaymentId) {
      await supabaseAdmin
        .from('payments')
        .update({ status: 'fulfilled', fulfilled_at: new Date().toISOString() })
        .eq('razorpay_payment_id', razorpayPaymentId)
    }

    console.log(`Webhook: Successfully unlocked property ${propertyId} for user ${userId}`)
    return new Response('OK', { status: 200 })

  } catch (error: any) {
    console.error('Webhook: Unexpected error:', error.message || error)
    return new Response('Internal Server Error', { status: 500 })
  }
})
