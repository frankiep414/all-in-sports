import {createClient} from '@supabase/supabase-js';
import {sendAdminRegistrationAlert} from '../../../lib/admin-registration-alert';
import {depositCents, isLeagueId, leagues, soloCents, totalCents} from '../../../lib/winter-leagues';

import {leagueStripeEnabled, startLeagueStripeDeposit} from '../../../lib/league-stripe-deposit';

export const dynamic = 'force-dynamic';
const fields = 'id,league,team_name,registration_type,payment_reference,paid_cents,reported_at,stripe_deposit_attempt';
const reply = (data: unknown, status = 200) =>
  Response.json(data, {status, headers: {'Cache-Control': 'no-store'}});
const unavailable = () => reply({error: 'League registrations are temporarily unavailable.'}, 503);

async function access(request: Request) {
  const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!token) return null;
  if (!url || !publicKey || !secret) throw Error('Missing Supabase configuration');
  const options = {auth: {persistSession: false, autoRefreshToken: false}};
  const {data: {user}, error} = await createClient(url, publicKey, options).auth.getUser(token);
  if (error || !user?.email || !user.email_confirmed_at) return null;
  return {user, db: createClient(url, secret, options)};
}

async function isAdmin(session: NonNullable<Awaited<ReturnType<typeof access>>>) {
  const {data, error} = await session.db.from('admin_users').select('user_id')
    .eq('user_id', session.user.id).maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export async function GET(request: Request) {
  try {
    const session = await access(request);
    if (!session) return reply({error: 'Sign in required.'}, 401);
    const admin = new URL(request.url).searchParams.get('admin') === '1';
    if (admin && !await isAdmin(session)) return reply({error: 'Admin access required.'}, 403);
    const query = session.db.from('winter_league_registrations')
      .select(admin ? fields + ',captain_email,slot' : fields).not('slot', 'is', null);
    if (!admin) query.eq('user_id', session.user.id);
    const {data, error} = await query.order('created_at');
    return error ? unavailable() : reply({registrations: data, card_enabled: Boolean(leagueStripeEnabled())});
  } catch { return unavailable(); }
}

export async function POST(request: Request) {
  try {
    const session = await access(request);
    if (!session) return reply({error: 'Sign in required.'}, 401);
    const body = await request.json().catch(() => null);
    if (!isLeagueId(body?.league)) return reply({error: 'Choose a league.'}, 400);
    const league = body.league;
    if (body.action === 'checkout') {
      if (!leagueStripeEnabled()) return reply({error: 'Card checkout is temporarily unavailable.'}, 503);
      const url = await startLeagueStripeDeposit(session.db, league, session.user.id, session.user.email!);
      return url ? reply({checkout_url: url}) : reply({error: 'Checkout is unavailable or payment is already processing. Refresh to check your status.'}, 409);
    }
    if (body.action === 'report') {
      const {data, error} = await session.db.from('winter_league_registrations')
        .update({reported_at: new Date().toISOString()}).eq('league', league)
        .eq('user_id', session.user.id).not('slot', 'is', null)
        .eq('paid_cents', 0).is('reported_at', null).is('stripe_deposit_attempt', null).select(fields).maybeSingle();
      if (error) return unavailable();
      if (data) await sendAdminRegistrationAlert({
        kind: 'league', id: data.id, name: data.team_name, email: session.user.email!,
        title: leagues[league].title, status: data.registration_type === 'solo' ? 'Individual Zelle payment reported · verify $105' : 'Zelle deposit reported · verify $250',
        details: ['Zelle memo: ' + data.payment_reference],
      });
      return data ? reply({reported: true}) : reply({error: 'Your payment is already reported or a card checkout is active.'}, 409);
    }
    if (Date.now() >= Date.parse(leagues[league].startsAt)) return reply({error: 'Registration is closed.'}, 409);
    const team = typeof body.team_name === 'string' ? body.team_name.trim().replace(/\s+/g, ' ') : '';
    const solo = body.registration_type === 'solo';
    if (!solo && (team.length < 2 || team.length > 80)) return reply({error: 'Enter a team name (2–80 characters).'}, 400);
    const {data: player, error: playerError} = await session.db.from('players')
      .select('id,full_name').ilike('email', session.user.email!.replace(/[\\%_]/g, '\\$&')).maybeSingle();
    if (playerError) return unavailable();
    if (!player) return reply({error: 'Complete your All In player profile before registering.', profile_required: true}, 403);
    const args = {p_league: league, p_user_id: session.user.id, p_email: session.user.email};
    const {data: registration, error} = solo
      ? await session.db.rpc('reserve_winter_league_solo', {
          ...args,
          p_player_name: player.full_name?.trim().length >= 2 ? player.full_name.trim().slice(0, 80) : 'Individual player',
        })
      : await session.db.rpc('reserve_winter_league_team', {...args, p_team: team});
    if (error?.message.includes('ALREADY_REGISTERED') || (!solo && registration?.registration_type === 'solo'))
      return reply({error: 'You already have a registration for this league.'}, 409);
    if (error?.message.includes('LEAGUE_FULL')) return reply({error: 'All eight spots are currently held or confirmed.'}, 409);
    if (error?.code === '23505') return reply({error: 'That team name is already registered.'}, 409);
    if (error) return unavailable();
    if (solo && registration?.id) await sendAdminRegistrationAlert({
      kind: 'league', id: registration.id + '-signup', name: registration.team_name,
      email: session.user.email!, title: leagues[league].title, status: 'Solo signup · team placement needed',
    });
    return reply({registered: true});
  } catch { return unavailable(); }
}

export async function PATCH(request: Request) {
  try {
    const session = await access(request);
    if (!session || !await isAdmin(session)) return reply({error: 'Admin access required.'}, 403);
    const body = await request.json().catch(() => null);
    if (typeof body?.id !== 'string' || !/^[a-f0-9-]{36}$/i.test(body.id))
      return reply({error: 'Invalid registration.'}, 400);
    const paid = body.paid_cents;
    const {data: row, error: lookupError} = await session.db.from('winter_league_registrations')
      .select('registration_type').eq('id', body.id).maybeSingle();
    if (lookupError) return unavailable();
    if (!row) return reply({error: 'Registration not found.'}, 404);
    const solo = row.registration_type === 'solo';
    const minimum = solo ? soloCents : depositCents;
    const maximum = solo ? soloCents : totalCents;
    if (body.release !== true && (!Number.isInteger(paid) || paid < minimum || paid > maximum))
      return reply({error: solo ? 'Enter the verified $105 season payment.' : 'Enter a verified total between $250 and $875.'}, 400);
    const query = session.db.from('winter_league_registrations')
      .update(body.release === true ? {slot: null} : {paid_cents: paid})
      .eq('id', body.id).not('slot', 'is', null);
    if (body.release === true) query.eq('paid_cents', 0);
    else query.lte('paid_cents', paid);
    query.or('stripe_deposit_attempt.is.null,paid_cents.gte.' + minimum);
    const {data, error} = await query.select('id').maybeSingle();
    if (error) return unavailable();
    return data ? reply({updated: true}) : reply({error: 'Registration changed or cannot be updated.'}, 409);
  } catch { return unavailable(); }
}
