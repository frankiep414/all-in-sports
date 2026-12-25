import { NextRequest, NextResponse, after } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function response(error: string, status: number) { return NextResponse.json({ error }, { status }); }
function clean(v: unknown, max: number) { return typeof v === 'string' ? v.trim().slice(0, max) : ''; }

async function captain(req: NextRequest) {
  const token = req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return response('Sign in to register.', 401);
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || !publicKey) return response('Account lookup unavailable.', 503);
  const opts = { auth: { persistSession: false, autoRefreshToken: false } };
  const auth = createClient(url, publicKey, opts);
  const { data: { user }, error } = await auth.auth.getUser(token);
  if (error || !user?.email_confirmed_at || !user.email) return response('Verify your email and sign in.', 401);
  const email = user.email.trim().toLowerCase();
  const db = createClient(url, key, opts);
  const { data: player, error: lookupError } = await db.from('players')
    .select('id,full_name,email,phone')
    .ilike('email', email.replace(/[\\%_]/g, '\\$&')).maybeSingle();
  if (lookupError) return response('Unable to load your Player ID. Please retry.', 503);
  if (!player || player.email?.toLowerCase() !== email) return response('Finish creating your All In Player ID.', 403);
  return { db, player, email, userId: user.id };
}

// A separate, internal alert for every newly saved live signup, not a payment confirmation.
// Resend's registration-specific idempotency key protects retries; delivery history lets
// administrators reconcile provider failures without changing the entrant's signup.
type AdminSignup = {
  id:string; division:'mens'|'coed'; registration_type:'team'|'solo';
  contact_name:string; contact_email:string; team_name:string|null;
  amount_cents:number; stripe_livemode:boolean;
};
async function notifyAdminSignup(db:ReturnType<typeof createClient<any>>, signup:AdminSignup, method:'zelle'|'stripe') {
  if (!signup.stripe_livemode) return;
  const to = 'allinsports.imom@gmail.com';
  const eventKey = 'holiday-cup-admin-signup:' + signup.id;
  let deliveryId:string|undefined;
  try {
    const {data:event,error:eventError} = await db.from('notification_events').upsert({
      event_key:eventKey,event_type:'admin_reminder',
      payload:{scope:'holiday_cup_admin_signup',holiday_registration_id:signup.id,division:signup.division,payment_method:method}
    },{onConflict:'event_key'}).select('id').single();
    if (eventError || !event) throw Error('Unable to record signup alert event');
    const {data:claim,error:claimError} = await db.from('notification_deliveries').insert({
      event_id:event.id,channel:'email',destination:to,status:'sending',provider:'resend',attempts:1
    }).select('id').single();
    if (claimError?.code === '23505') return;
    if (claimError || !claim) throw Error('Unable to record signup alert delivery');
    deliveryId = claim.id;
  } catch (error) {
    // Tracking failure must not prevent either the registration or the internal alert.
    console.error('Holiday Cup admin signup alert tracking failed', signup.id);
  }
  const division = signup.division === 'mens' ? 'Men’s' : 'Coed';
  const solo = signup.registration_type === 'solo';
  const entry = solo ? 'Solo player' : 'Team';
  const subject = 'New Holiday Giveback Cup signup — ' + division + ' ' + entry;
  const text = [
    'A new Holiday Giveback Cup registration was saved.',
    'Division: ' + division,
    'Entry: ' + entry,
    ...(solo ? [] : ['Team: ' + (signup.team_name || '')]),
    'Contact: ' + signup.contact_name,
    'Email: ' + signup.contact_email,
    'Payment method: ' + (method === 'zelle' ? 'Zelle' : 'Card / Stripe'),
    'Payment status at signup: Pending — not reserved until payment is confirmed.',
    (solo ? 'Solo fee due: $' : 'Deposit due: $') + (signup.amount_cents/100).toFixed(2),
    ...(solo ? [] : ['Balance after deposit: $375']),
    'Registration ID: ' + signup.id,
    'Manage registrations: https://www.allinsportsnj.com/admin/holiday-giveback'
  ].join('\n');
  const apiKey=process.env.CARMITA_RESEND_API_KEY || process.env.RESEND_API_KEY;
  let receiptId:string|null=null;
  let failure='resend_not_configured';
  let attempts=0;
  if (apiKey) {
    for (let i=0;i<2;i++) {
      attempts++;
      try {
        const response=await fetch('https://api.resend.com/emails',{
          method:'POST',
          headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json','Idempotency-Key':eventKey},
          body:JSON.stringify({from:'All In Sports <events@allinsportsnj.com>',to:[to],subject,text}),
          signal:AbortSignal.timeout(6000)
        });
        const result=await response.json().catch(()=>({}));
        if (response.ok && typeof result.id==='string' && result.id) { receiptId=result.id; break; }
        failure='resend_http_'+response.status;
        if (response.status!==429 && response.status<500) break;
      } catch { failure='resend_timeout_or_network'; }
    }
  }
  if (!receiptId) console.error('Holiday Cup admin signup email failed',signup.id,failure);
  if (deliveryId) {
    try {
      const {error} = await db.from('notification_deliveries').update({
        status:receiptId?'sent':'failed',provider_message_id:receiptId,
        error_code:receiptId?null:failure,attempts,updated_at:new Date().toISOString()
      }).eq('id',deliveryId);
      if (error) console.error('Holiday Cup admin signup alert status update failed',signup.id);
    } catch { console.error('Holiday Cup admin signup alert status update failed',signup.id); }
  }
}

const zelleFields = 'id,division,registration_type,payment_method,team_name,zelle_memo,zelle_reported_at,payment_status,balance_paid_at,amount_cents';

export async function GET(req: NextRequest) {
  const account = await captain(req);
  if (account instanceof Response) return account;
  const {data: registrations, error} = await account.db.from('holiday_giveback_registrations')
    .select(zelleFields).eq('captain_user_id',account.userId)
    .or('payment_method.eq.zelle,and(registration_type.eq.solo,payment_status.eq.paid)')
    .eq('stripe_livemode',process.env.VERCEL_ENV === 'production').order('created_at',{ascending:false});
  if (error) return response('Unable to load registrations.',503);
  return NextResponse.json({ registrations, name: account.player.full_name, email: account.email },
    { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(req: NextRequest) {
  const account = await captain(req);
  if (account instanceof Response) return account;
  const { db, player, email, userId } = account;
  if (!['preview', 'production'].includes(process.env.VERCEL_ENV || '') || process.env.HOLIDAY_CHECKOUT_ENABLED === 'false') return response('Registration payments are not enabled yet.', 503);
  const closes = Date.parse('2026-12-26T09:00:00-05:00');
  if (Date.now() >= closes) return response('Registration is closed.', 410);
  const live = process.env.VERCEL_ENV === 'production';
  const stripeKey = process.env.CARMITA_STRIPE_SECRET_KEY || (!live ? process.env.STRIPE_SECRET_KEY : undefined);
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return response('Invalid request.', 400); }
  if (!body || typeof body !== 'object') return response('Invalid request.', 400);
  if (body.action === 'reportZelle') {
    if (typeof body.id !== 'string') return response('Choose a registration.',400);
    const {data,error} = await db.from('holiday_giveback_registrations')
      .update({zelle_reported_at:new Date().toISOString()})
      .eq('id',body.id).eq('captain_user_id',userId).eq('payment_method','zelle')
      .eq('stripe_livemode',live).eq('payment_status','pending').is('zelle_reported_at',null)
      .select(zelleFields).maybeSingle();
    if (error || !data) return response('Refresh to see the latest payment status.',409);
    return NextResponse.json({registration:data});
  }
  const division = body.division;
  if (division !== 'coed' && division !== 'mens') return response('Choose Coed or Men’s to register.',400);
  const divisionName = division === 'mens' ? 'Men’s' : 'Coed';
  const type = body.registrationType;
  if (type !== 'team' && type !== 'solo') return response('Choose a registration type.', 400);
  const name = clean(player.full_name, 120);
  const phone = clean(player.phone, 40), teamName = clean(body.teamName, 120);
  const activities = ['soccer'];
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      (type === 'team' && !teamName))
    return response('Please complete all required fields.', 400);
  const solo = type === 'solo';
  const amount = solo ? 5000 : 12500;
  const id = randomUUID();
  const registration: AdminSignup & {captain_player_id:number;captain_user_id:string;contact_phone:string|null;activities:string[];payment_status:'pending'} = {
    id, division, captain_player_id: player.id, captain_user_id: userId, registration_type: type, contact_name: name, contact_email: email,
    contact_phone: phone || null, team_name: solo ? null : teamName,
    activities, amount_cents: amount, payment_status: 'pending', stripe_livemode: live
  };
  const method = body.paymentMethod ?? 'stripe';
  if (method !== 'zelle' && method !== 'stripe') return response('Choose Stripe or Zelle.',400);
  const duplicateMessage = solo
    ? 'A solo entry already exists for this account. Check both divisions or contact All In Sports to change divisions.'
    : 'A Zelle entry already exists for this team name. Check both divisions or use a distinct team name.';
  const entries = () => db.from('holiday_giveback_registrations')
    .select('id,division,registration_type,payment_method,team_name,zelle_memo,zelle_reported_at,payment_status,balance_paid_at,amount_cents,stripe_checkout_session_id,created_at')
    .eq('captain_user_id',userId).eq('stripe_livemode',live).eq('registration_type',type).eq('division',division);
  const {data: existing, error: lookupError} = solo
    ? await entries().maybeSingle()
    : await entries().eq('payment_method','zelle')
      .ilike('team_name',teamName.replace(/[\\%_]/g, ch => '\\' + ch)).maybeSingle();
  if (lookupError) return response('Unable to check existing payments.',503);
  if (existing) {
    if (existing.payment_method === 'zelle' || existing.payment_status === 'paid') {
      return NextResponse.json({registration:existing});
    }
    // Never issue a second payable session for a solo player.
    const sessionId = existing.stripe_checkout_session_id;
    if (sessionId) {
      if (!stripeKey) return response('Checkout is unavailable.',503);
      const endpoint = 'https://api.stripe.com/v1/checkout/sessions/' + encodeURIComponent(sessionId);
      const headers = {Authorization:'Bearer ' + stripeKey};
      const result = await fetch(endpoint,{headers,cache:'no-store'});
      if (!result.ok) return response('Unable to check your previous payment.',503);
      const session = await result.json();
      if (session.status === 'open' && method === 'stripe') return NextResponse.json({checkoutUrl:session.url});
      if (session.status === 'open' && method === 'zelle') {
        const expired = await fetch(endpoint + '/expire',{method:'POST',headers});
        if (!expired.ok) return response('Refresh to check your card payment.',409);
      } else if (session.status !== 'expired') {
        return response('Your payment is being confirmed. Refresh in a moment.',409);
      }
    } else if (Date.now() - Date.parse(existing.created_at) < 60000) {
      return response('Checkout is starting. Try again in a minute.',409);
    }
    const cleanup = db.from('holiday_giveback_registrations')
      .delete().eq('id',existing.id).eq('payment_status','pending').eq('payment_method','stripe')
      .eq('registration_type','solo');
    const {error: cleanupError} = await (sessionId
      ? cleanup.eq('stripe_checkout_session_id',sessionId)
      : cleanup.is('stripe_checkout_session_id',null));
    if (cleanupError) return response('Unable to refresh checkout.',503);
  }
  if (method === 'zelle') {
    const {data,error} = await db.from('holiday_giveback_registrations')
      .insert({...registration,payment_method:'zelle',zelle_memo:'CUP-' + id.slice(0,13).toUpperCase()})
      .select(zelleFields).single();
    if (error?.code === '23505') {
      return response(duplicateMessage,409);
    }
    if (error) return response('Unable to create Zelle registration.',503);
    if (live) after(() => notifyAdminSignup(db, registration, 'zelle'));
    return NextResponse.json({registration:data});
  }
  if (!(live ? /^(sk_live_|rk_live_)/.test(stripeKey || '') : /^(sk_test_|rk_test_)/.test(stripeKey || '')) || !process.env.CARMITA_RESEND_API_KEY || !process.env.CARMITA_STRIPE_WEBHOOK_SECRET || !siteUrl || !/^https:\/\//.test(siteUrl) || (live && new URL(siteUrl).hostname !== 'allinsportsnj.com' && live && new URL(siteUrl).hostname !== 'www.allinsportsnj.com')) return response('Checkout is not configured.', 503);
  const {error:insertError} = await db.from('holiday_giveback_registrations').insert(registration);
  if (insertError?.code === '23505') return response(duplicateMessage,409);
  if (insertError) { console.error('Holiday Giveback registration insert failed', { code: insertError.code }); return response('Unable to start registration.', 503); }
  if (live) after(() => notifyAdminSignup(db, registration, 'stripe'));
  try {
    const params = new URLSearchParams({
      mode: 'payment',
      'payment_method_types[0]': 'card',
      expires_at: String(Math.floor(Math.min(Date.now()+3600000, Math.max(closes,Date.now()+1860000))/1000)),
      'line_items[0][price_data][product_data][description]': divisionName + ' 5v5 · December 26 · ' + (solo ? 'Solo entry paid in full.' : '$500 entry. Remaining $375 due before the tournament.'),
      success_url: `${siteUrl.replace(/\/$/, '')}/holiday-giveback/thank-you?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${siteUrl.replace(/\/$/, '')}/holiday-giveback?payment=cancelled`,
      customer_email: email,
      'line_items[0][price_data][currency]': 'usd',
      'line_items[0][price_data][unit_amount]': String(amount),
      'line_items[0][price_data][product_data][name]': solo ? 'Holiday Giveback Cup — Solo Player' : 'Holiday Giveback Cup — Team Deposit',
      'line_items[0][quantity]': '1',
      'metadata[holiday_registration_id]': id,
      'metadata[division]': division,
      'payment_intent_data[metadata][division]': division,
      'payment_intent_data[metadata][holiday_registration_id]': id
    });
    const r = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST', headers: {
        Authorization: `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Idempotency-Key': `holiday-giveback-registration-${id}`
      }, body: params.toString(), cache: 'no-store'
    });
    const session = await r.json() as { id?: string; url?: string; error?: { message?: string } };
    if (!r.ok || !session.id || !session.url || !session.url.startsWith('https://checkout.stripe.com/'))
      throw new Error('Stripe checkout session creation failed');
    const { data: linkedRegistration, error: saveError } = await db.from('holiday_giveback_registrations')
      .update({ stripe_checkout_session_id: session.id })
      .eq('id', id).eq('payment_status', 'pending')
      .select('id').maybeSingle();
    if (saveError || !linkedRegistration) {
      console.error('Holiday Giveback session link failed', { code: saveError?.code || 'NO_ROW_UPDATED' });
      // Never return a checkout URL that is not linked to a registration.
      // Expire the orphaned Stripe session as a best-effort cleanup.
      try {
        const expired = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(session.id)}/expire`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${stripeKey}` },
          cache: 'no-store'
        });
        if (!expired.ok) console.error('Holiday Giveback orphaned session expiration failed', { status: expired.status });
      } catch { console.error('Holiday Giveback orphaned session expiration request failed'); }
      return response('Unable to finish checkout setup.', 503);
    }
    return NextResponse.json({ checkoutUrl: session.url });
  } catch (e) {
    console.error('Holiday Giveback checkout creation failed', e instanceof Error ? e.message : 'Unknown error');
    return response('Unable to open secure checkout. Please try again.', 503);
  }
}
