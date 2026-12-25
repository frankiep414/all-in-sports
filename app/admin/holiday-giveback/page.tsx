'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';

type Registration = { division: 'coed' | 'mens'; payment_method: string; zelle_memo: string | null; zelle_reported_at: string | null; balance_paid_at: string | null; id: string; registration_type: string; contact_name: string; contact_email: string; contact_phone: string | null; team_name: string | null; activities: string[]; amount_cents: number; payment_status: string; created_at: string; paid_at: string | null; confirmation_email_status: string; confirmation_email_sent_at: string | null; confirmation_email_id: string | null };
type Report = { registrations: Registration[]; totalCount: number; truncated: boolean; paidCount: number; paidAmountCents: number };
const money = (cents: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
function csvCell(value: unknown) { return '"' + String(value ?? '').replace(/^[=+@\-\t\r]/, "'$&").replace(/"/g, '""') + '"'; }

export default function HolidayAdminPage() {
  const [report, setReport] = useState<Report | null>(null);
  const [message, setMessage] = useState('Loading registrations…');
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authNotice, setAuthNotice] = useState('');
  const [signedIn, setSignedIn] = useState(false);
  function client() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) throw new Error('Authentication unavailable.');
    return createClient(url, key);
  }
  async function sendCode() {
    setAuthBusy(true); setAuthNotice('');
    try {
      const { error } = await client().auth.signInWithOtp({
        email: email.trim(), options: { shouldCreateUser: false }
      });
      if (error) throw error;
      setCodeSent(true); setAuthNotice('Check your email for a verification code.');
    } catch (e) { setAuthNotice(e instanceof Error ? e.message : 'Unable to send code.'); }
    finally { setAuthBusy(false); }
  }
  async function verifyCode() {
    setAuthBusy(true); setAuthNotice('');
    try {
      const { error } = await client().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
      if (error) throw error;
      setSignedIn(true);
      await refresh();
    } catch (e) { setAuthNotice(e instanceof Error ? e.message : 'Unable to verify code.'); }
    finally { setAuthBusy(false); }
  }
  async function signOut() {
    await client().auth.signOut();
    setReport(null); setSignedIn(false); setCodeSent(false); setCode(''); setMessage('Please sign in with your admin account.');
  }
  async function refresh() {
    setBusy(true); setMessage('Loading registrations…');
    try {
      const auth = client();
      const { data: { session } } = await auth.auth.getSession();
      if (!session?.access_token) { setSignedIn(false); throw new Error('Please sign in with your admin account.'); }
      setSignedIn(true);
      const response = await fetch('/api/admin/holiday-giveback', { headers: { Authorization: `Bearer ${session.access_token}` }, cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to load registrations.');
      setReport(result); setMessage('');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Unable to load registrations.'); }
    finally { setBusy(false); }
  }
  useEffect(() => { void refresh(); }, []);
  async function updatePayment(r: Registration, deposit = false) {
    if (busy || !window.confirm(deposit ? (r.payment_status === 'paid' ? 'Retry the confirmation email?' : 'Confirm you received ' + money(r.amount_cents) + ' by Zelle from ' + (r.team_name || r.contact_name) + ' with memo ' + r.zelle_memo + '?') : (r.balance_paid_at ? 'Undo the $375 payment record for ' : 'Confirm you received $375 from ') + r.team_name + '? This will not charge or refund a card.')) return;
    setBusy(true);
    try {
      const { data: { session } } = await client().auth.getSession();
      if (!session) throw new Error('Sign in again.');
      const res = await fetch('/api/admin/holiday-giveback', {
        method:'PATCH', headers:{Authorization:'Bearer ' + session.access_token,'Content-Type':'application/json'},
        body:JSON.stringify(deposit ? {id:r.id,action:'confirmZelle'} : {id:r.id,previous:r.balance_paid_at})
      });
      if (!res.ok) throw new Error((await res.json()).error || 'Update failed');
      await refresh();
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Refresh and check the balance.'); }
    finally { setBusy(false); }
  }
  function downloadCsv() {
    if (!report) return;
    const headings = ['ID','Division','Type','Name','Email','Phone','Team','Activities','Initial payment USD','Method','Zelle Memo','Reported At','Payment Status','Email Status','Email Accepted At','Resend Email ID','Created At','Paid At','Balance Paid At','Collected USD','Due USD'];
    const lines = report.registrations.map(r => [r.id,r.division,r.registration_type,r.contact_name,r.contact_email,r.contact_phone,r.team_name,r.activities.join(' / '),(r.amount_cents / 100).toFixed(2),r.payment_method,r.zelle_memo,r.zelle_reported_at,r.payment_status,r.confirmation_email_status,r.confirmation_email_sent_at,r.confirmation_email_id,r.created_at,r.paid_at,r.balance_paid_at,r.payment_status==='paid'?(r.amount_cents/100 + (r.balance_paid_at ? 375 : 0)):0,r.registration_type==='team'&&r.payment_status==='paid'&&!r.balance_paid_at?375:0].map(csvCell).join(','));
    const csv = [headings.map(csvCell).join(','), ...lines].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = href; a.download = 'holiday-giveback-registrations.csv'; a.click();
    URL.revokeObjectURL(href);
  }
  const cellStyle = { padding: '14px 16px', borderBottom: '1px solid #273241', verticalAlign: 'top' as const, lineHeight: 1.5 };
  const emailCellStyle = { ...cellStyle, minWidth: 230, overflowWrap: 'anywhere' as const };
  const emailAttentionCount = report?.registrations.filter(r => r.payment_status === 'paid' && r.confirmation_email_status !== 'sent').length || 0;
  const paidTeams = report?.registrations.filter(r => r.registration_type === 'team' && r.payment_status === 'paid').length || 0;
  const outstanding = report?.registrations.filter(r => r.registration_type === 'team' && r.payment_status === 'paid' && !r.balance_paid_at).length || 0;
  return <main style={{ minHeight: '100vh', background: '#0c1018', color: '#fff', padding: '30px max(20px, 4vw)' }}>
    <Link href="/holiday-giveback" style={{ color: '#e2b8ff' }}>← Back to tournament</Link>
    <h1>Holiday Giveback Cup · Registrations</h1>
    <p>Verify Zelle payments using the memo. New solo registrations are $50; verify each registration’s recorded amount. Teams pay a $125 deposit. Stripe confirms card payments. Record the $375 balance here after collecting it separately. Records are separated by Stripe payment mode (live in Production, test in Preview).</p>
    {!signedIn && <section style={{ maxWidth: 430, padding: 24, margin: '22px 0', border: '1px solid #394357', borderRadius: 14, background: '#141c29' }}>
      <h2 style={{ marginTop: 0 }}>Admin sign in</h2>
      <p>Use the email associated with your authorized All In Sports admin account.</p>
      <form onSubmit={e => { e.preventDefault(); void (codeSent ? verifyCode() : sendCode()); }} style={{ display: 'grid', gap: 12 }}>
        <label htmlFor="carmita-admin-email">Email address</label>
        <input id="carmita-admin-email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} disabled={codeSent || authBusy} style={{ padding: 12, fontSize: 16, borderRadius: 8 }} />
        {codeSent && <><label htmlFor="carmita-admin-code">Email verification code</label><input id="carmita-admin-code" type="text" inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={e => setCode(e.target.value)} style={{ padding: 12, fontSize: 16, borderRadius: 8 }} /></>}
        <button type="submit" disabled={authBusy} style={{ padding: 12, cursor: 'pointer' }}>{authBusy ? 'Please wait…' : codeSent ? 'Verify and open dashboard' : 'Send verification code'}</button>
        {codeSent && <button type="button" onClick={() => { setCodeSent(false); setCode(''); setAuthNotice(''); }} style={{ padding: 10 }}>Use a different email</button>}
        {authNotice && <p role="status">{authNotice}</p>}
      </form>
    </section>}
    {signedIn && <button type="button" onClick={() => void signOut()} style={{ padding: 12, marginRight: 12 }}>Sign out</button>}
    <button type="button" onClick={() => void refresh()} disabled={busy || !signedIn} style={{ padding: 12, marginRight: 12 }}>Refresh</button>
    <button type="button" onClick={downloadCsv} disabled={!report} style={{ padding: 12 }}>Export CSV</button>
    {message && <p role="status">{message}</p>}
    {report && <>
      <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', margin: '24px 0' }}>
        <strong>Verified initial payments: {money(report.paidAmountCents)}</strong>
        <strong>Total collected: {money(report.paidAmountCents + (paidTeams - outstanding) * 37500)}</strong>
        <strong>Reserved teams: {paidTeams}</strong>
        <strong>Paid solo players: {report.registrations.filter(r => r.registration_type === 'solo' && r.payment_status === 'paid').length}</strong>
        <strong>Outstanding balances: {money(outstanding * 37500)}</strong>
        <strong>All registration attempts: {report.totalCount}</strong>
        <strong>Paid registrations needing email review: {emailAttentionCount}</strong>
      </div>
      {report.truncated && <p role="alert" style={{ color: '#ffce86' }}>Showing only the latest 1,000 records. Totals and CSV are incomplete; use database reporting for full figures.</p>}
      <p style={{ opacity: .75, fontSize: 13 }}>On smaller screens, scroll the table horizontally to see every column.</p>
      <div style={{ overflowX: 'auto', maxWidth: '100%', border: '1px solid #273241', borderRadius: 12 }}>
        <table style={{ width: '100%', minWidth: 1280, borderCollapse: 'collapse', textAlign: 'left', tableLayout: 'auto' }}>
          <thead><tr>{['Created','Division','Type','Participant / Captain','Team','Activities','Email','Phone','Amount','Payment','Balance','Confirmation Email'].map(x => <th key={x} style={{ ...cellStyle, color: '#d8e4f2', whiteSpace: 'nowrap', borderBottom: '2px solid #607080' }}>{x}</th>)}</tr></thead>
          <tbody>{report.registrations.map(r => <tr key={r.id}>
            <td style={{ ...cellStyle, minWidth: 150 }}>{new Date(r.created_at).toLocaleString()}</td>
            <td style={cellStyle}>{r.division === 'mens' ? 'Men’s' : 'Coed'}</td><td style={cellStyle}>{r.registration_type}</td><td style={{ ...cellStyle, minWidth: 155 }}>{r.contact_name}</td><td style={{ ...cellStyle, minWidth: 130 }}>{r.team_name || '—'}</td>
            <td style={{ ...cellStyle, minWidth: 135 }}>{r.activities.join(', ')}</td><td style={emailCellStyle}>{r.contact_email}</td><td style={{ ...cellStyle, whiteSpace: 'nowrap' }}>{r.contact_phone || '—'}</td>
            <td style={{ ...cellStyle, whiteSpace: 'nowrap' }}>{money(r.amount_cents)}</td><td style={cellStyle}>{r.payment_method === 'stripe' ? 'Stripe · ' + r.payment_status : <>
              <strong>Zelle · {r.payment_status === 'paid' ? 'Verified' : r.zelle_reported_at ? 'Reported · verify receipt' : 'Awaiting transfer'}</strong><br/>{r.zelle_memo}
              {(r.payment_status !== 'paid' || r.confirmation_email_status !== 'sent') &&
                <button type="button" disabled={busy} onClick={()=>updatePayment(r,true)} style={{display:'block',padding:8}}>
                  {r.payment_status === 'paid' ? 'Retry confirmation email' : 'Confirm ' + money(r.amount_cents) + ' received'}
                </button>}
            </>}</td><td style={cellStyle}>{r.payment_status !== 'paid' ? 'Not reserved' : r.registration_type === 'solo' ? 'Paid in full' : <><span>{r.balance_paid_at ? 'Paid ' + new Date(r.balance_paid_at).toLocaleDateString() : '$375 due'}</span>
              <button type="button" disabled={busy} onClick={()=>updatePayment(r)} style={{display:'block',padding:8,borderRadius:6,background:'#ffe098',color:'#111',whiteSpace:'nowrap'}}>{r.balance_paid_at ? 'Undo payment record' : 'Record $375 received'}</button></>}</td><td style={{ ...cellStyle, minWidth: 175 }}>{r.payment_status === 'paid' ? (r.confirmation_email_status === 'sent' ? 'Sent (accepted)' : r.confirmation_email_status === 'failed' ? 'Failed — needs attention' : 'Pending / not yet verified') : '—'}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </>}
  </main>;
}
