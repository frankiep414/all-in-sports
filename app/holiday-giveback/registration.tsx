'use client';

import { useState, type FormEvent } from 'react';

export default function HolidayRegistration() {
  
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [team, setTeam] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');



  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const r = await fetch('/api/holiday-giveback/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          registrationType: 'team',
          contactName: name,
          contactEmail: email,
          contactPhone: phone,
          teamName: team,
          activities: ['soccer']
        })
      });
      const data = await r.json();
      if (!r.ok || typeof data.checkoutUrl !== 'string') throw new Error(data.error || 'Unable to start checkout.');
      window.location.assign(data.checkoutUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to start checkout.');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ maxWidth: 650, margin: '12px auto', padding: 24, border: '1px solid #467566', borderRadius: 20, background: '#0c231e', color: 'white', textAlign: 'left' }}>

      <p style={{marginBottom:16}}>Team entry: $525. Pay $125 now to reserve your spot. Remaining $400 due before the tournament.</p>
      {<label style={{ display: 'block', marginBottom: 14 }}>Team name *
        <input required maxLength={120} value={team} onChange={e => setTeam(e.target.value)} placeholder="Your team name" style={field} />
      </label>}
      <label style={{ display: 'block', marginBottom: 14 }}>Captain name *
        <input required minLength={2} maxLength={120} value={name} onChange={e => setName(e.target.value)} autoComplete="name" style={field} />
      </label>
      <label style={{ display: 'block', marginBottom: 14 }}>Email address *
        <input required type="email" maxLength={254} value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" style={field} />
      </label>
      <label style={{ display: 'block', marginBottom: 14 }}>Phone number (optional)
        <input type="tel" maxLength={40} value={phone} onChange={e => setPhone(e.target.value)} autoComplete="tel" style={field} />
      </label>

      <button type="submit" disabled={busy} style={{ display: 'block', width: '100%', border: 0, borderRadius: 12, padding: '16px 20px', background: '#ffda73', color: '#1c1125', fontWeight: 800, cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.65 : 1 }}>
        {busy ? 'Opening secure checkout…' : 'PAY $125 DEPOSIT'}
      </button>
      {error && <p role="alert" style={{ color: '#ffb7b7', marginTop: 12 }}>{error}</p>}
      <p style={{ marginTop: 12, fontSize: 13, opacity: 0.8 }}>No All In Sports account required. Registration is confirmed only after payment is verified.</p>
    </form>
  );
}

const field: React.CSSProperties = {
  display: 'block', width: '100%', boxSizing: 'border-box', padding: 12, marginTop: 6,
  borderRadius: 8, border: '1px solid #8d759d', background: '#fff', color: '#15121a'
};
