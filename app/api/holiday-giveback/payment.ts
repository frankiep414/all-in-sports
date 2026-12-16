import { createClient } from '@supabase/supabase-js';

// Called only after the shared Stripe endpoint verifies the raw request signature.
export async function recordHolidayPayment(event: any, url: string, key: string, live: boolean) {
  const session = event.data?.object;
  if (session?.object !== 'checkout.session' || session.payment_status !== 'paid' || session.mode !== 'payment' ||
      typeof session.id !== 'string' || typeof session.metadata?.holiday_registration_id !== 'string')
    return Response.json({ received: true });
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: reg, error } = await db.from('holiday_giveback_registrations')
    .select('id,stripe_livemode,amount_cents,currency,payment_status,stripe_checkout_session_id,confirmation_email_status')
    .eq('id', session.metadata.holiday_registration_id).maybeSingle();
  if (error) return Response.json({ error: 'Database unavailable' }, { status: 503 });
  if (!reg || reg.stripe_livemode !== live || session.livemode !== live || reg.stripe_checkout_session_id !== session.id || reg.amount_cents !== session.amount_total ||
      reg.currency !== session.currency || event.livemode !== live)
    return Response.json({ error: 'Payment mismatch' }, { status: 400 });
  if (reg.payment_status !== 'paid' && reg.payment_status !== 'pending') return Response.json({ error: 'Invalid payment state' }, { status: 409 });
  if (reg.payment_status === 'pending') {
  const { data: updatedRegistration, error: updateError } = await db.from('holiday_giveback_registrations').update({
    payment_status: 'paid',
    stripe_payment_intent_id: typeof session.payment_intent === 'string' ? session.payment_intent : null,
    stripe_livemode: event.livemode,
    paid_at: new Date().toISOString()
  }).eq('id', reg.id).eq('payment_status', 'pending')
    .select('id').maybeSingle();
  if (updateError) { console.error('Holiday payment update failed', { code: updateError.code }); return Response.json({ error: 'Retry later' }, { status: 503 }); }
  if (!updatedRegistration) {
    // Another delivery may have processed this registration concurrently.
    // Retry so the next delivery re-reads the persisted payment state.
    return Response.json({ error: 'Payment state changed; retry' }, { status: 503 });
  }
  }
  return sendCupConfirmation(db,reg.id);
}

export async function sendCupConfirmation(db: ReturnType<typeof createClient<any>>, registrationId: string) {
  const {data:details,error:detailError}=await db.from('holiday_giveback_registrations').select('division,amount_cents,registration_type,contact_name,contact_email,team_name,confirmation_email_status').eq('id',registrationId).single();
  if(detailError||!details)return Response.json({error:'Details unavailable'},{status:503});
  if(details.confirmation_email_status==='sent')return Response.json({received:true});
  const emailKey=process.env.CARMITA_RESEND_API_KEY;
  if(!emailKey)return Response.json({error:'Email not configured'},{status:503});
  const divisionName = details.division === 'mens' ? 'Men’s' : 'Coed';
  const mail=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+emailKey,'Content-Type':'application/json','Idempotency-Key':'holiday-giveback-'+registrationId},body:JSON.stringify({from:'All In Sports <events@allinsportsnj.com>',to:[details.contact_email],subject:`Holiday Giveback Cup — ${divisionName} spot confirmed`,text:details.registration_type === 'solo' ? `Hi ${details.contact_name}, your Holiday Giveback Cup solo spot is confirmed. You paid ${details.amount_cents / 100} in full. All In Sports will assign you to a team in the ${divisionName} division. December 26, 9 AM–1 PM, SoFive Meadowlands. Please bring toys for Eva’s Village.` : 'Hi '+details.contact_name+', your team '+details.team_name+' is confirmed in the '+divisionName+' division. Team entry: $500. Deposit paid: $125. Remaining balance: $375 due before the tournament. December 26, 9 AM–1 PM, SoFive Meadowlands. Please bring toys to donate to Eva’s Village.'}),signal:AbortSignal.timeout(20000)}).catch(()=>null);
  if(!mail?.ok)return Response.json({error:'Email retry'},{status:503});
  const receipt=await mail.json().catch(()=>({}));
  const {error:markError}=await db.from('holiday_giveback_registrations').update({confirmation_email_status:'sent',confirmation_email_id:receipt.id||null,confirmation_email_sent_at:new Date().toISOString()}).eq('id',registrationId);
  if(markError)return Response.json({error:'Email tracking retry'},{status:503});
  return Response.json({received:true});
}
