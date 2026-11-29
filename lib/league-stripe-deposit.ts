import type {SupabaseClient} from '@supabase/supabase-js';
import {regularCardPriceCents} from './dual-payment-pricing';
import {depositCents, soloCents, type LeagueId, leagues} from './winter-leagues';

export const cardDepositCents = regularCardPriceCents(depositCents);
export const leagueStripeEnabled = () =>
  process.env.VERCEL_ENV === 'production' &&
  process.env.PICKUP_STRIPE_LIVE_ENABLED === 'true' &&
  process.env.PICKUP_STRIPE_LIVE_SECRET_KEY?.startsWith('sk_live_') &&
  process.env.PICKUP_STRIPE_LIVE_WEBHOOK_SECRET?.startsWith('whsec_');

const checkoutFields = 'id,registration_type,stripe_deposit_attempt,stripe_deposit_started_at,stripe_deposit_session_id';
const origin = 'https://allinsportsnj.com';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

async function stripeRequest(path: string, form?: URLSearchParams, attempt?: string) {
  const response = await fetch('https://api.stripe.com/v1/checkout/sessions' + path, {
    method: form ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + process.env.PICKUP_STRIPE_LIVE_SECRET_KEY,
      ...(form ? {'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': 'ais-league-deposit-' + attempt} : {}),
    },
    body: form,
    signal: AbortSignal.timeout(12000),
    cache: 'no-store',
  });
  if (!response.ok) throw Error('Stripe request failed');
  return response.json();
}

export async function startLeagueStripeDeposit(db: SupabaseClient, league: LeagueId, userId: string, email: string): Promise<string | null> {
  const eligible = () => db.from('winter_league_registrations').select(checkoutFields)
    .eq('league', league).eq('user_id', userId).not('slot', 'is', null)
    .eq('paid_cents', 0).is('reported_at', null).maybeSingle();
  let {data: row, error} = await eligible();
  if (error) throw error;
  if (!row) return null;

  if (row.stripe_deposit_session_id) {
    const previous = await stripeRequest('/' + encodeURIComponent(row.stripe_deposit_session_id));
    if (previous.status === 'open' && previous.payment_status === 'unpaid' &&
        typeof previous.url === 'string' && previous.url.startsWith('https://checkout.stripe.com/')) return previous.url;
    await applyLeagueStripeDeposit(db, previous);
    if (previous.status !== 'expired') return null;
    const refreshed = await eligible();
    if (refreshed.error) throw refreshed.error;
    row = refreshed.data;
    if (!row) return null;
  }

  // A failed create cannot redirect the captain until the session ID is saved.
  // Once its fixed Stripe expiration has passed, release a stranded attempt.
  if (!row.stripe_deposit_session_id && row.stripe_deposit_attempt &&
      Date.parse(row.stripe_deposit_started_at) + 3600000 <= Date.now()) {
    const cleared = await db.from('winter_league_registrations')
      .update({stripe_deposit_attempt: null, stripe_deposit_started_at: null})
      .eq('id', row.id).eq('stripe_deposit_attempt', row.stripe_deposit_attempt)
      .is('stripe_deposit_session_id', null).eq('paid_cents', 0).select(checkoutFields).maybeSingle();
    if (cleared.error) throw cleared.error;
    if (!cleared.data) return null;
    row = cleared.data;
  }

  if (!row.stripe_deposit_attempt) {
    const claim = await db.from('winter_league_registrations')
      .update({stripe_deposit_attempt: crypto.randomUUID(), stripe_deposit_started_at: new Date().toISOString()})
      .eq('id', row.id).not('slot', 'is', null).eq('paid_cents', 0)
      .is('reported_at', null).is('stripe_deposit_attempt', null).select(checkoutFields).maybeSingle();
    if (claim.error) throw claim.error;
    if (!claim.data) return null;
    row = claim.data;
  }
  const attempt = row.stripe_deposit_attempt;
  const solo = row.registration_type === 'solo';
  const form = new URLSearchParams({
    mode: 'payment',
    client_reference_id: row.id,
    customer_email: email,
    success_url: origin + '/compete/register?league=' + league + '&payment=returned',
    cancel_url: origin + '/compete/register?league=' + league,
    'payment_method_types[0]': 'card',
    'metadata[flow]': 'winter_league_deposit',
    'metadata[attempt]': attempt,
    ...(solo ? {'metadata[registration_type]': 'solo'} : {}),
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'usd',
    'line_items[0][price_data][unit_amount]': String(solo ? regularCardPriceCents(soloCents) : cardDepositCents),
    'line_items[0][price_data][product_data][name]': leagues[league].title + (solo ? ' — Individual season registration' : ' — Team deposit'),
    expires_at: String(Math.floor(Date.parse(row.stripe_deposit_started_at) / 1000) + 3600),
  });
  const session = await stripeRequest('', form, attempt);
  if (typeof session.id !== 'string' || !session.id.startsWith('cs_live_') ||
      typeof session.url !== 'string' || !session.url.startsWith('https://checkout.stripe.com/'))
    throw Error('Invalid Stripe checkout');
  const saved = await db.from('winter_league_registrations').update({stripe_deposit_session_id: session.id})
    .eq('id', row.id).eq('stripe_deposit_attempt', attempt).eq('paid_cents', 0).select('id').maybeSingle();
  if (saved.error) throw saved.error;
  return saved.data ? session.url : null;
}

export async function applyLeagueStripeDeposit(db: SupabaseClient, session: any) {
  const id = session.client_reference_id;
  const attempt = session.metadata?.attempt;
  const solo = session.metadata?.registration_type === 'solo';
  const baseCents = solo ? soloCents : depositCents;
  if (session.metadata?.flow !== 'winter_league_deposit' || session.object !== 'checkout.session' ||
      session.livemode !== true || session.mode !== 'payment' || session.amount_total !== regularCardPriceCents(baseCents) ||
      session.currency !== 'usd' || typeof id !== 'string' || !uuid.test(id) ||
      typeof attempt !== 'string' || !uuid.test(attempt) ||
      typeof session.id !== 'string' || !session.id.startsWith('cs_live_')) return;
  const paid = session.status === 'complete' && session.payment_status === 'paid';
  const expired = session.status === 'expired' && session.payment_status === 'unpaid';
  if (!paid && !expired) return;
  const update = paid ? {paid_cents: baseCents, stripe_deposit_session_id: session.id} :
    {stripe_deposit_attempt: null, stripe_deposit_started_at: null, stripe_deposit_session_id: null};
  const {error} = await db.from('winter_league_registrations').update(update)
    .eq('id', id).eq('registration_type', solo ? 'solo' : 'team').eq('stripe_deposit_attempt', attempt).eq('paid_cents', 0)
    .not('slot', 'is', null).is('reported_at', null)
    .or('stripe_deposit_session_id.is.null,stripe_deposit_session_id.eq.' + session.id);
  if (error) throw error;
}
