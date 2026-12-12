'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { createClient } from '@supabase/supabase-js';

const signIn = '/?auth=1&returnTo=%2Fholiday-giveback%23register';
const checkout = '/api/holiday-giveback/checkout';
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);

export default function HolidayRegistration() {
  const [status, setStatus] = useState<'checking'|'guest'|'profile'|'ready'|'error'>('checking');
  const [captain, setCaptain] = useState({name:'', email:''});
  const [team, setTeam] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!session) { setStatus('guest'); return; }
      if (event === 'TOKEN_REFRESHED') return;
      setStatus('checking');
      fetch(checkout, {headers:{Authorization:'Bearer ' + session.access_token}, cache:'no-store'})
        .then(async res => {
          const data = await res.json();
          if (!active) return;
          if (res.ok) { setCaptain(data); setStatus('ready'); }
          else setStatus(res.status === 401 ? 'guest' : res.status === 403 ? 'profile' : 'error');
        }).catch(() => { if (active) setStatus('error'); });
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || status !== 'ready') return;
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
        body:JSON.stringify({registrationType:'team',teamName:team})
      });
      if (res.status === 401 || res.status === 403) {
        setStatus(res.status === 401 ? 'guest' : 'profile');
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.checkoutUrl) throw new Error(data.error || 'Unable to open checkout.');
      window.location.assign(data.checkoutUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to start checkout.');
    } finally { setBusy(false); }
  }

  return <div style={{margin:'12px auto',padding:22,border:'1px solid #467566',borderRadius:20,background:'#0c231e',color:'white'}}>
    <p style={{marginBottom:16}}><strong>$525 per team</strong> · Pay $125 now to reserve your spot. The remaining $400 is due before the tournament.</p>
    {status === 'checking' ? <p role="status">Checking your account…</p> :
      status === 'error' ? <p role="alert">Couldn’t load your profile. <a href="/holiday-giveback#register" onClick={e=>{e.preventDefault();window.location.reload()}}>Retry</a></p> :
      status !== 'ready' ? <>
        <p>Team captains need a free All In Sports account and Player ID. You’ll come right back here to register your team.</p>
        <a style={action} href={signIn}>{status === 'profile' ? 'Complete your Player ID →' : 'Create an account or log in →'}</a>
      </> : <form onSubmit={submit}>
        <p style={{marginBottom:16,overflowWrap:'anywhere'}}>Captain · <strong>{captain.name}</strong><br/>{captain.email}</p>
        <label>Team name *
          <input required maxLength={120} value={team} onChange={e=>setTeam(e.target.value)} placeholder="Your team name" style={field}/>
        </label>
        <button type="submit" disabled={busy} style={action}>{busy ? 'Opening secure checkout…' : 'Pay $125 deposit'}</button>
        {error && <p role="alert" style={{color:'#ffb7b7'}}>{error}</p>}
        <p style={{marginTop:12,fontSize:14}}>Your spot is confirmed once Stripe verifies your payment.</p>
      </form>}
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
