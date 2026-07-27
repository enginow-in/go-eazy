import { serve } from "https://deno.land/std@0.177.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0'

const ALLOWED_ORIGINS = [
  'https://goeazy.in', 'https://www.goeazy.in',
  'https://goeazy.vercel.app', 'https://goeazy.app', 'https://www.goeazy.app',
]

function getCorsHeaders(req: Request) {
  const origin = req.headers.get('origin') || ''
  const isLocalhost = origin.startsWith('http://localhost:')
  const allowed = (ALLOWED_ORIGINS.includes(origin) || isLocalhost) ? origin : ALLOWED_ORIGINS[0]
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  }
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  const encoder = new TextEncoder()
  const aBytes = encoder.encode(a)
  const bBytes = encoder.encode(b)
  let diff = 0
  for (let i = 0; i < aBytes.length; i++) { diff |= aBytes[i] ^ bBytes[i] }
  return diff === 0
}

async function verifySignature(orderId: string, paymentId: string, signature: string, secret: string): Promise<boolean> {
  const text = `${orderId}|${paymentId}`
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signatureBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(text))
  const hashHex = Array.from(new Uint8Array(signatureBuffer)).map(b => b.toString(16).padStart(2, '0')).join('')
  return timingSafeEqual(hashHex, signature)
}

serve(async (req: Request) => {
  const corsHeaders = getCorsHeaders(req)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const body = await req.json()
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, property_data } = body

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !property_data) {
      return new Response(JSON.stringify({ error: 'Missing required fields' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400,
      })
    }

    // 1. Authenticate user
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401,
      })
    }

    const token = authHeader.replace('Bearer ', '')
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!

    // Use service role key to validate ES256 JWTs
    const supabaseAdmin = createClient(
      supabaseUrl,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { persistSession: false } }
    )

    const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(token)
    if (authError || !authData?.user) {
      console.error('Auth failed:', authError?.message)
      return new Response(JSON.stringify({ error: 'Authentication failed' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401,
      })
    }

    const user = authData.user

    // 2. Verify HMAC signature (timing-safe)
    const secret = Deno.env.get('RAZORPAY_KEY_SECRET')!
    const isValid = await verifySignature(razorpay_order_id, razorpay_payment_id, razorpay_signature, secret)
    if (!isValid) {
      return new Response(JSON.stringify({ error: 'Invalid payment signature' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 403,
      })
    }

    // 3. Cross-validate with Razorpay API — ensure amount is exactly ₹199
    const keyId = Deno.env.get('RAZORPAY_KEY_ID')!
    const auth = btoa(`${keyId}:${secret}`)
    const payResp = await fetch(`https://api.razorpay.com/v1/payments/${razorpay_payment_id}`, {
      headers: { Authorization: `Basic ${auth}` }
    })

    if (!payResp.ok) {
      return new Response(JSON.stringify({ error: 'Could not validate payment with Razorpay' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 502,
      })
    }

    const payment = await payResp.json()
    if (payment.order_id !== razorpay_order_id) {
      return new Response(JSON.stringify({ error: 'Order ID mismatch' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 403,
      })
    }
    // In test mode, status is 'authorized'; in live mode, it's 'captured'
    if (!['captured', 'authorized'].includes(payment.status)) {
      return new Response(JSON.stringify({ error: `Payment not completed: ${payment.status}` }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 403,
      })
    }
    if (payment.amount !== 19900) {
      return new Response(JSON.stringify({ error: 'Amount tampered' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 403,
      })
    }

    // 4. RECORD THE MONEY BEFORE CREATING ANYTHING.
    // The old flow went straight to the insert below. When that insert failed
    // (bad column, RLS, constraint, transient outage) the landlord had already
    // paid ₹199 and got back a 500 with nothing written anywhere — the payment
    // was unrecoverable because we never stored the Razorpay payment ID.
    const { data: ledgerRow, error: ledgerError } = await supabaseAdmin
      .from('payments')
      .insert({
        user_id: user.id,
        user_email: user.email,
        purpose: 'property_listing',
        property_title: property_data?.title ?? null,
        razorpay_order_id,
        razorpay_payment_id,
        amount_paise: 19900,
        currency: 'INR',
        status: 'captured',
        source: 'client',
      })
      .select('id, status, property_id')
      .single()

    const alreadyRecorded = ledgerError?.code === '23505'

    if (ledgerError && !alreadyRecorded) {
      console.error('Ledger write failed:', ledgerError)
      return new Response(JSON.stringify({
        error: 'Could not record payment. Do not retry — contact support with your payment ID.',
        razorpay_payment_id,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500,
      })
    }

    let ledger = ledgerRow
    if (alreadyRecorded) {
      const { data: existing } = await supabaseAdmin
        .from('payments')
        .select('id, status, property_id')
        .eq('razorpay_payment_id', razorpay_payment_id)
        .maybeSingle()
      ledger = existing ?? null

      // This payment already produced a listing. Return it instead of charging
      // the landlord's payment a second time or creating a duplicate.
      if (ledger?.status === 'fulfilled' && ledger?.property_id) {
        const { data: existingProperty } = await supabaseAdmin
          .from('properties')
          .select()
          .eq('id', ledger.property_id)
          .maybeSingle()

        return new Response(JSON.stringify({ success: true, property: existingProperty, already_fulfilled: true }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200,
        })
      }
      // Otherwise the earlier attempt failed part-way — fall through and retry
      // the listing creation against the payment that is already on file.
    }

    // 5. All checks pass — create the property using the same admin client
    const { data: property, error: insertError } = await supabaseAdmin
      .from('properties')
      .insert({
        ...property_data,
        landlord_id: user.id,
      })
      .select()
      .single()

    if (insertError) {
      console.error('Failed to insert property:', insertError)
      await supabaseAdmin
        .from('payments')
        .update({ status: 'fulfillment_failed', failure_reason: insertError.message })
        .eq('razorpay_payment_id', razorpay_payment_id)

      return new Response(JSON.stringify({
        error: 'Your payment was received but the listing could not be created. It is recorded against your account — retrying will not charge you again.',
        razorpay_payment_id,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500,
      })
    }

    await supabaseAdmin
      .from('payments')
      .update({
        status: 'fulfilled',
        property_id: property.id,
        fulfilled_at: new Date().toISOString(),
      })
      .eq('razorpay_payment_id', razorpay_payment_id)

    return new Response(JSON.stringify({ success: true, property }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200,
    })

  } catch (error: any) {
    console.error('Unexpected error in verify-listing-payment:', error.message)
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' }, status: 500,
    })
  }
})
