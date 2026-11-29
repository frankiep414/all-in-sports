'use client';

import {useEffect, useState, type FormEvent} from 'react';
import {createClient} from '@supabase/supabase-js';
import Link from 'next/link';
import {depositCents, leagueIds, leagues, leagueVenue, soloCents, totalCents, type LeagueId} from '../../../lib/winter-leagues';

import {regularCardPriceCents} from '../../../lib/dual-payment-pricing';

type Registration = {
  id: string; league: LeagueId; team_name: string; registration_type: 'team' | 'solo'; payment_reference: string;
  paid_cents: number; stripe_deposit_attempt: string | null; reported_at: string | null; captain_email?: string;
};

const money = (cents: number) => (cents / 100).toLocaleString('en-US', {style: 'currency', currency: 'USD'});
const endpoint = '/api/league-registrations';
const panel = {border: '1px solid #38536a', borderRadius: 16, padding: 24, marginBlock: 20};
const button = {background: '#95d9ff', color: '#08101a', border: 0, borderRadius: 8, padding: '12px 18px', fontWeight: 800, cursor: 'pointer'};

async function call(token: string, admin: boolean, method = 'GET', body?: object) {
  const response = await fetch(endpoint + (admin ? '?admin=1' : ''), {
    method, headers: {Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(Error(data.error || 'Please try again.'), {profileRequired: data.profile_required === true});
  return data;
}

export default function LeagueRegistration({league, admin = false, initialType}: {league?: LeagueId; admin?: boolean; initialType?: 'team' | 'solo'}) {
  const [type, setType] = useState(initialType);
  const [token, setToken] = useState('');
  const [rows, setRows] = useState<Registration[]>([]);
  const [cardEnabled, setCardEnabled] = useState(false);
  const [profileRequired, setProfileRequired] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
    void (async () => {
      try {
        const {data} = await supabase.auth.getSession();
        if (!active) return;
        const accessToken = data.session?.access_token;
        if (accessToken) {
          setToken(accessToken);
          const result = await call(accessToken, admin);
          if (active) { setRows(result.registrations); setCardEnabled(result.card_enabled); }
        }
      } catch (error) {
        if (active) setMessage((error as Error).message);
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => { active = false; };
  }, [admin]);

  async function update(method: string, body: object) {
    setBusy(true);
    setMessage('');
    setProfileRequired(false);
    try {
      const result = await call(token, admin, method, body);
      if (result.checkout_url) {
        window.location.assign(result.checkout_url);
        return;
      }
      const refreshed = await call(token, admin);
      setRows(refreshed.registrations);
      setCardEnabled(refreshed.card_enabled);
    } catch (error) {
      setMessage((error as Error).message);
      setProfileRequired(Boolean((error as {profileRequired?: boolean}).profileRequired));
    } finally { setBusy(false); }
  }

  function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void update('POST', {league, registration_type: type, team_name: new FormData(event.currentTarget).get('team_name')});
  }

  const registration = rows.find(row => row.league === league);
  const solo = (registration?.registration_type || type) === 'solo';
  const due = solo ? soloCents : depositCents;
  const paymentLabel = solo ? 'payment' : 'deposit';
  const selected = league ? leagues[league] : null;
  const returnTo = admin ? '/admin/leagues' : '/compete/register?league=' + league + (type ? '&type=' + type : '');
  return <main style={{minHeight: '100vh', background: '#080b10', color: '#f6f8fb', padding: 'clamp(24px,5vw,64px)'}}>
    <div style={{maxWidth: 820, margin: 'auto'}}>
      <Link href={admin ? '/admin' : '/compete'} style={{color: '#95d9ff'}}>← {admin ? 'Admin' : 'All leagues'}</Link>
      <h1>{admin ? 'League registrations' : selected?.title || 'Register for a league'}</h1>
      {selected && <p>{selected.day}, {selected.date} · 9:30–11:00 p.m.<br />{leagueVenue}</p>}
      {!ready && <p>Loading registration…</p>}
      {message && <p role="alert">{message}</p>}
      {profileRequired && <Link href={'/?auth=1&returnTo=' + encodeURIComponent(returnTo)} style={{color: '#95d9ff'}}>Complete your player profile →</Link>}
      {ready && !token && (admin || type) && <Link style={{...button, display: 'inline-block'}} href={'/?auth=1&returnTo=' + encodeURIComponent(returnTo)}>Sign in to All In</Link>}
      {ready && token && admin && leagueIds.map(id => <section key={id} style={panel}>
        <h2>{leagues[id].title}</h2>
        <p>{rows.filter(row => row.league === id && row.registration_type === 'team' && row.paid_cents >= depositCents).length} of 8 teams confirmed · {rows.filter(row => row.league === id && row.registration_type === 'solo').length} solo signups</p>
        {rows.filter(row => row.league === id).map(row => {
          const individual = row.registration_type === 'solo';
          const minCents = individual ? soloCents : depositCents;
          const maxCents = individual ? soloCents : totalCents;
          return <article key={row.id} style={{borderTop: '1px solid #38536a', paddingBlock: 16, overflowWrap: 'anywhere'}}>
          <strong>{row.team_name}</strong> · {individual ? 'Solo player' : 'Team'} · {row.captain_email}
          <p>{row.payment_reference}<br />{row.paid_cents ? 'Payment verified' : row.reported_at ? 'Payment reported' : row.stripe_deposit_attempt ? 'Stripe checkout started' : 'Awaiting payment'} · {money(row.paid_cents)} received</p>
          {row.paid_cents < maxCents && (!row.stripe_deposit_attempt || row.paid_cents > 0) && <form onSubmit={event => {
            event.preventDefault();
            const amount = Number(new FormData(event.currentTarget).get('paid'));
            void update('PATCH', {id: row.id, paid_cents: Math.round(amount * 100)});
          }}>
            <label>Total received ($) <input name="paid" type="number" required min={Math.max(minCents, row.paid_cents) / 100} max={maxCents / 100} step="0.01" defaultValue={Math.max(minCents, row.paid_cents) / 100} /></label>{' '}
            <button style={button} disabled={busy}>Save verified total</button>
          </form>}
          {!row.paid_cents && !row.stripe_deposit_attempt && <button disabled={busy} onClick={() => {
            if (window.confirm('Remove this unpaid registration? Check Zelle for payments first.'))
              void update('PATCH', {id: row.id, release: true});
          }}>Remove unpaid registration</button>}
        </article>; })}
      </section>)}
      {selected && <section style={panel}>
        {!registration && <fieldset style={{border: 0, padding: 0, margin: '0 0 20px'}}>
          <legend style={{fontWeight: 800, marginBottom: 12}}>How are you signing up?</legend>
          <div style={{display: 'flex', flexWrap: 'wrap', gap: 12}}>
            {(['team', 'solo'] as const).map(option => <button key={option} type="button"
              aria-pressed={type === option} disabled={busy} onClick={() => {setType(option); setMessage('');}}
              style={{...button, background: type === option ? '#95d9ff' : '#182633',
                color: type === option ? '#08101a' : '#f6f8fb'}}>
              {option === 'team' ? 'Team · $875' : 'Solo · $105'}
            </button>)}
          </div>
        </fieldset>}
        {(type || registration) && <>
          <h2>{solo ? '$105 per player' : '$875 per team'} · 7-week season</h2>
          {solo ? <p>Sign up on your own. All In Sports will contact you about team placement.</p> :
            <p>Reserve your spot with a $250 Zelle deposit{cardEnabled ? ' or ' + money(regularCardPriceCents(depositCents)) + ' by card' : ''}. The remaining $625 is paid weekly.</p>}
          {ready && token && !registration && (Date.now() < Date.parse(selected.startsAt) ?
            <form onSubmit={register}>
              {!solo && <label style={{display: 'block', marginBottom: 12}}>Team name<br />
                <input style={{padding: 10, marginTop: 6, maxWidth: '100%'}} name="team_name" required minLength={2} maxLength={80} />
              </label>}
              <button style={button} disabled={busy}>{solo ? 'Register as a solo player' : 'Register team'}</button>
            </form> : <p>Registration is closed.</p>)}
          {registration && <>
            <h3>{registration.team_name}</h3>
            {registration.paid_cents >= due ? <>
              <p>{solo ? 'Season payment received. All In Sports will contact you about team placement.' :
                'Team spot confirmed. ' + money(registration.paid_cents) + ' received · ' + money(totalCents - registration.paid_cents) + ' remaining.'}</p>
              {!solo && registration.paid_cents < totalCents && <p>Send weekly payments to allinsports.imom@gmail.com using the same memo below.</p>}
            </> : registration.reported_at ? <p>Zelle {paymentLabel} reported. All In Sports will verify your payment.</p> : <>
              {cardEnabled && <p><button style={button} disabled={busy} onClick={() => void update('POST', {league, action: 'checkout'})}>
                {registration.stripe_deposit_attempt ? 'Resume card checkout' : 'Pay by card via Stripe'} · {money(regularCardPriceCents(due))}
              </button></p>}
              {registration.stripe_deposit_attempt ? <p>Card checkout started. Refresh this page after payment to see your confirmation.</p> : <>
                <p>Send your {money(due)} {paymentLabel} by Zelle to <strong>allinsports.imom@gmail.com</strong>. Verify that the recipient is ALL IN SPORTS IMOM LLC.</p>
                <button style={button} disabled={busy} onClick={() => void update('POST', {league, action: 'report'})}>I sent my Zelle {paymentLabel}</button>
              </>}
            </>}
            <p style={{overflowWrap: 'anywhere'}}>Zelle memo <strong>{registration.payment_reference}</strong></p>
          </>}
        </>}
      </section>}
    </div>
  </main>;
}
