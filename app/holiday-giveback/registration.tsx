'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { createClient } from '@supabase/supabase-js';

const signIn = '/?auth=1&returnTo=%2Fholiday-giveback%23register';
const checkout = '/api/holiday-giveback/checkout';
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);

type ZelleRegistration = {
  id: string; division: 'coed' | 'mens'; registration_type: 'solo' | 'team'; payment_method: string; team_name: string | null; zelle_memo: string; zelle_reported_at: string | null;
  payment_status: string; balance_paid_at: string | null; amount_cents: number;
};

export default function HolidayRegistration() {
  const [status, setStatus] = useState<'checking'|'guest'|'profile'|'ready'|'error'>('checking');
  const [captain, setCaptain] = useState({name:'', email:''});
  const [registrations, setRegistrations] = useState<ZelleRegistration[]>([]);
  const [method, setMethod] = useState<'stripe'|'zelle'>('stripe');
  const [solo, setSolo] = useState(false);
  const [division, setDivision] = useState<'coed' | 'mens' | ''>('');
  const divisionEntries = registrations.filter(row => row.division === division);
  const soloEntry = divisionEntries.find(row => row.registration_type === 'solo');
  const [team, setTeam] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const saved = sessionStorage.getItem('cup-division');
    if (saved === 'coed' || saved === 'mens') setDivision(saved);
    setSolo(sessionStorage.getItem('cup-mode') === 'solo');
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!session) { setStatus('guest'); return; }
      if (event === 'TOKEN_REFRESHED') return;
      setStatus('checking');
      fetch(checkout, {headers:{Authorization:'Bearer ' + session.access_token}, cache:'no-store'})
        .then(async res => {
          const data = await res.json();
          if (!active) return;
          if (res.ok) { setCaptain(data); setRegistrations(data.registrations); setStatus('ready'); }
          else setStatus(res.status === 401 ? 'guest' : res.status === 403 ? 'profile' : 'error');
        }).catch(() => { if (active) setStatus('error'); });
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  async function submit(reportId?: string) {
    if (!division || busy || status !== 'ready') return;
    setBusy(true);
    setError('');
    try {
      const {data:{session}} = await supabase.auth.getSession();
      if (!session || session.user.email?.toLowerCase() !== captain.email) {
        setStatus('guest');
        return;
      }
      const res = await fetch(checkout, {
        method:'POST',
        headers:{'Content-Type':'application/json', Authorization:'Bearer ' + session.access_token},
        body:JSON.stringify(reportId ? {action:'reportZelle',id:reportId} : {division,registrationType:solo ? 'solo' : 'team',teamName:solo ? null : team,paymentMethod:method})
      });
      if (res.status === 401 || res.status === 403) {
        setStatus(res.status === 401 ? 'guest' : 'profile');
        return;
      }
      const data = await res.json();
      if (res.ok && data.registration) {
        const registration: ZelleRegistration = data.registration;
        setRegistrations(previous => [registration,...previous.filter(row=>row.id !== registration.id)]);
        setTeam('');
        return;
      }
      if (!res.ok || !data.checkoutUrl) throw new Error(data.error || 'Unable to open checkout.');
      window.location.assign(data.checkoutUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to start checkout.');
    } finally { setBusy(false); }
  }

  return <div style={{margin:'12px auto',padding:22,border:'1px solid #467566',borderRadius:20,background:'#0c231e',color:'white'}}>
    <fieldset disabled={busy} style={{border:0,padding:0,margin:'0 0 20px'}}>
      <legend style={{fontWeight:800,marginBottom:8}}>Choose your division</legend>
      <div style={{display:'flex',gap:10}}>
        {(['coed','mens'] as const).map(value => (
          <label key={value} style={{flex:1,padding:'12px 4px',borderRadius:10,textAlign:'center',
            cursor:'pointer',fontWeight:800,border:'1px solid #ffda73',
            background:division === value ? '#ffda73' : 'transparent',
            color:division === value ? '#10241d' : '#fff'}}>
            <input type="radio" name="division" checked={division === value} onChange={()=>{
              setDivision(value);
              sessionStorage.setItem('cup-division',value);
              setTeam('');
              setError('');
            }}/> {value === 'mens' ? 'Men’s' : 'Coed'}
          </label>
        ))}
      </div>
    </fieldset>
    <fieldset disabled={busy} style={{display:'flex', flexWrap:'wrap', gap:16, border:0, padding:0, marginBottom:16}}>
      <legend style={{marginBottom:8}}>How are you registering?</legend>
      {(['team','solo'] as const).map(mode => <label key={mode} style={{cursor:'pointer',fontWeight:700}}>
        <input type="radio" name="entry" checked={solo === (mode === 'solo')} onChange={()=>{
          setSolo(mode === 'solo');
          setError('');
          sessionStorage.setItem('cup-mode',mode);
        }}/> {mode === 'solo' ? 'Solo player · $50' : 'Team · $500'}
      </label>)}
    </fieldset>
    {solo ? <p style={{marginBottom:16}}>Pay $50 in full. All In Sports will assign you to a team in your selected division.</p> :
    <p style={{marginBottom:16}}><strong>$500 per team</strong> · Pay $125 now to reserve your spot. The remaining $375 is due before the tournament.</p>}
    {!division ? <p>Select Coed or Men’s above to continue.</p> : status === 'checking' ? <p role="status">Checking your account…</p> :
      status === 'error' ? <p role="alert">Couldn’t load your profile. <a href="/holiday-giveback#register" onClick={e=>{e.preventDefault();window.location.reload()}}>Retry</a></p> :
      status !== 'ready' ? <>
        <p>Pay by card or Zelle. Sign in or create a free All In Sports account with a Player ID to continue.</p>
        <a style={action} href={signIn}>{status === 'profile' ? 'Complete your Player ID →' : 'Create an account or log in →'}</a>
      </> : <>
        {divisionEntries.filter(row => (row.registration_type === 'solo') === solo).map(row=><section key={row.id} style={{padding:16,marginBottom:16,border:'1px solid #608377',borderRadius:10}}>
          <h3>{division === 'coed' ? 'Coed' : 'Men’s'} · {solo ? 'Solo registration' : row.team_name} · {row.payment_method === 'stripe' ? 'Card' : 'Zelle'}</h3>
          {row.payment_status === 'paid' ? <p role="status">Spot confirmed. {solo || row.balance_paid_at ? 'Paid in full.' : '$125 received. Remaining balance: $375.'}</p> :
            <>
              <p role="status"><strong>{solo ? 'You’ve' : row.team_name + ' has'} successfully signed up!</strong> {solo ? 'Your spot' : 'Your team’s spot'} will be reserved once All In Sports confirms your {solo ? `$${row.amount_cents / 100} payment` : '$125 deposit'}.</p>
              {row.zelle_reported_at ? <p>You’ve reported your transfer. We’ll email you once it’s confirmed.</p> : <>
              <p>Send <strong>{solo ? `$${row.amount_cents / 100}` : '$125'}</strong> to <strong style={{overflowWrap:'anywhere'}}>allinsports.imom@gmail.com</strong> in Zelle.
                Check that the recipient is <strong>ALL IN SPORTS IMOM LLC</strong>.</p>
              <p>Include this memo: <strong>{row.zelle_memo}</strong></p>
              <button type="button" disabled={busy} style={action} onClick={()=>submit(row.id)}>I sent my {solo ? `$${row.amount_cents / 100} Zelle payment` : '$125 Zelle deposit'}</button>
              </>}
            </>}
        </section>)}
        {(!solo || !soloEntry) && <form onSubmit={(event: FormEvent<HTMLFormElement>)=>{event.preventDefault();void submit();}}>
        {!solo && divisionEntries.some(row => row.registration_type === 'team') && <h3>Register another team</h3>}
        <p style={{marginBottom:16,overflowWrap:'anywhere'}}>{solo ? 'Player' : 'Captain'} · <strong>{captain.name}</strong><br/>{captain.email}</p>
        {!solo && <label>Team name *
          <input required maxLength={120} value={team} onChange={e=>setTeam(e.target.value)} placeholder="Your team name" style={field}/>
        </label>}
        <fieldset style={{marginTop:16,padding:12}}><legend>How would you like to pay?</legend>
          <label style={{display:'block',padding:4}}><input type="radio" name="method" checked={method==='stripe'} onChange={()=>setMethod('stripe')}/> Card via Stripe</label>
          <label style={{display:'block',padding:4}}><input type="radio" name="method" checked={method==='zelle'} onChange={()=>setMethod('zelle')}/> Zelle transfer</label>
        </fieldset>
        <button type="submit" disabled={busy} style={action}>{busy ? 'Please wait…' : method === 'stripe' ? (solo ? 'Pay $50 by card' : 'Pay $125 by card') : 'Get Zelle instructions'}</button>

        <p style={{marginTop:12,fontSize:14}}>{method === 'stripe' ? 'Your spot is confirmed once Stripe verifies your payment.' : 'All In Sports confirms your spot after verifying your transfer.'}</p>
      </form>}
      {error && <p role="alert" style={{color:'#ffb7b7'}}>{error}</p>}</>}
  </div>;
}

const action: React.CSSProperties = {
  display:'block',boxSizing:'border-box',width:'100%',padding:15,marginTop:16,borderRadius:12,
  background:'#ffda73',color:'#1c1125',fontWeight:800,textDecoration:'none',textAlign:'center',cursor:'pointer',border:0
};

const field: React.CSSProperties = {
  display: 'block', width: '100%', boxSizing: 'border-box', padding: 12, marginTop: 6,
  borderRadius: 8, border: '1px solid #8d759d', background: '#fff', color: '#15121a'
};
