import { sendCupConfirmation } from '../../holiday-giveback/payment';
import { createClient } from '@supabase/supabase-js';
export const dynamic = 'force-dynamic';
export const GET = handle;
export const PATCH = handle;
async function handle(request: Request) {
  const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return Response.json({ error: 'Sign in required.' }, { status: 401 });
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !publicKey || !secret) return Response.json({ error: 'Not configured.' }, { status: 503 });
  const auth = createClient(url, publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error: authError } = await auth.auth.getUser(token);
  if (authError || !user?.email_confirmed_at) return Response.json({ error: 'Sign in required.' }, { status: 401 });
  const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: admin, error: adminError } = await db.from('admin_users').select('user_id').eq('user_id', user.id).maybeSingle();
  if (adminError || !admin) return Response.json({ error: 'Admin only.' }, { status: 403 });
  if (request.method === 'PATCH') {
    const body = await request.json().catch(() => null);
    if (body?.action === 'confirmZelle' && typeof body.id === 'string') {
      const scope = {id:body.id,payment_method:'zelle',stripe_livemode:process.env.VERCEL_ENV === 'production'};
      const {data:updated,error} = await db.from('holiday_giveback_registrations')
        .update({payment_status:'paid',paid_at:new Date().toISOString(),zelle_verified_by:user.id})
        .match(scope).eq('payment_status','pending').select('id').maybeSingle();
      if (error) return Response.json({error:'Unable to verify payment.'},{status:503});
      if (!updated) {
        const {data:paid} = await db.from('holiday_giveback_registrations').select('id').match(scope)
          .eq('payment_status','paid').maybeSingle();
        if (!paid) return Response.json({error:'Zelle registration unavailable.'},{status:409});
      }
      const confirmation = await sendCupConfirmation(db,body.id);
      if (!confirmation.ok) return Response.json({error:'Payment verified. Refresh and retry the confirmation email.'},{status:503});
      return Response.json({saved:true});
    }
    if (!body || typeof body.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.id) ||
        !(body.previous === null || typeof body.previous === 'string')) {
      return Response.json({error:'Invalid balance request.'}, {status:400});
    }
    const paid = body.previous === null;
    const change = db.from('holiday_giveback_registrations')
      .update({balance_paid_at:paid ? new Date().toISOString() : null, balance_paid_by:paid ? user.id : null})
      .eq('registration_type','team')
      .eq('id',body.id).eq('stripe_livemode',process.env.VERCEL_ENV === 'production')
      .eq('payment_status','paid');
    const {data:row,error} = await (paid ? change.is('balance_paid_at',null) : change.eq('balance_paid_at',body.previous))
      .select('id').maybeSingle();
    if (error || !row) return Response.json({error:'Balance could not be changed. Refresh and check the payment status.'},{status:409});
    return Response.json({saved:true});
  }
  const { data, error, count } = await db.from('holiday_giveback_registrations')
    .select('id,division,payment_method,zelle_memo,zelle_reported_at,registration_type,contact_name,contact_email,contact_phone,team_name,activities,amount_cents,payment_status,created_at,paid_at,confirmation_email_status,confirmation_email_sent_at,confirmation_email_id,stripe_livemode,balance_paid_at', { count: 'exact' })
    .eq('stripe_livemode', process.env.VERCEL_ENV === 'production').order('created_at', { ascending: false }).limit(1000);
  if (error) return Response.json({ error: 'Unable to load registrations.' }, { status: 503 });
  const rows = data || [];
  return Response.json({
    registrations: rows,
    totalCount: count || 0,
    truncated: (count || 0) > rows.length,
    paidCount: rows.filter(row => row.payment_status === 'paid').length,
    paidAmountCents: rows.filter(row => row.payment_status === 'paid').reduce((sum, row) => sum + row.amount_cents, 0)
  }, { headers: { 'Cache-Control': 'no-store' } });
}
