import {createClient} from '@supabase/supabase-js';
import twilio from 'twilio';
export const dynamic='force-dynamic';
export const maxDuration=60;
type Candidate={id:number;name:string;email:string;phone:string|null;emailEligible:boolean;smsEligible:boolean;emailStatus:string|null;smsStatus:string|null};
const noStore={'Cache-Control':'private, no-store'};
function json(data:unknown,status=200){return Response.json(data,{status,headers:noStore});}
function normalizePhone(value:string|null){const digits=(value||'').replace(/\D/g,'');return digits.length===10?'+1'+digits:digits.length===11&&digits.startsWith('1')?'+'+digits:null;}
async function run(request:Request,method:'GET'|'POST'){
 const token=request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
 const cron=method==='GET'&&!!process.env.CRON_SECRET&&token===process.env.CRON_SECRET;
 if(!token)return json({error:'Admin sign-in required.'},401);
 if(cron){const now=Date.now();if(now<Date.parse('2026-12-18T13:00:00Z')||now>=Date.parse('2026-12-18T16:00:00Z'))return json({skipped:'Outside one-time reminder window.'});}
 const url=process.env.SUPABASE_URL||process.env.NEXT_PUBLIC_SUPABASE_URL;
 const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,secret=process.env.SUPABASE_SECRET_KEY;
 if(!url||!key||!secret)return json({error:'Configuration unavailable.'},503);
 const db=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
 if(!cron){
  const auth=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error}=await auth.auth.getUser(token);
  if(error||!user?.email_confirmed_at)return json({error:'Admin sign-in required.'},401);
  const {data:role,error:roleError}=await db.from('admin_users').select('user_id').eq('user_id',user.id).maybeSingle();
  if(roleError)return json({error:'Admin verification unavailable.'},503);
  if(!role)return json({error:'Admin only.'},403);
 }
 const send=cron||method==='POST';
 if(send&&process.env.VERCEL_ENV!=='production')return json({error:'Sending is disabled outside production.'},403);
 let selected:Set<number>|null=null;
 if(method==='POST'){const body=await request.json().catch(()=>null);if(body?.confirm!==true||!Array.isArray(body.playerIds)||body.playerIds.length>500||!body.playerIds.every((x:unknown)=>typeof x==='number'&&Number.isSafeInteger(x)))return json({error:'Confirm a valid preview first.'},400);selected=new Set<number>(body.playerIds);}
 try{
  const users=new Map<string,{id:string;verified:boolean}>();
  for(let page=1;page<=100;page++){
   const {data,error}=await db.auth.admin.listUsers({page,perPage:100});
   if(error)throw Error('Account lookup failed.');
   for(const u of data.users)if(u.email)users.set(u.email.toLowerCase(),{id:u.id,verified:!!u.email_confirmed_at});
   if(data.users.length<100)break;
   if(page===100)throw Error('Account list too large.');
  }
  const {data:roster,error:rosterError}=await db.from('players').select('id,full_name,email,phone').eq('consent_source','admin_game_day_quick_add').order('id').limit(1000);
  if(rosterError||!roster||roster.length>=1000)throw Error('Complete roster unavailable.');
  const pending=roster.filter(p=>!users.get((p.email||'').toLowerCase())?.verified);
  const candidates:Candidate[]=[];
  for(let i=0;i<pending.length;i+=100){
   const rows=pending.slice(i,i+100),ids=rows.map(p=>p.id);
   const {data:history,error:historyError}=await db.from('game_day_claim_notifications').select('player_id,channel,status').in('player_id',ids);
   const {data:ledger,error:ledgerError}=await db.from('player_activation_reminders').select('player_id,channel,status').in('player_id',ids);
   if(historyError||ledgerError)throw Error('Reminder history unavailable.');
   for(const p of rows){
    const email=(p.email||'').trim().toLowerCase(),phone=normalizePhone(p.phone),account=users.get(email);
    const emailStatus=ledger?.find(n=>n.player_id===p.id&&n.channel==='email')?.status||null;
    const smsStatus=ledger?.find(n=>n.player_id===p.id&&n.channel==='sms')?.status||null;
    const priorEmail=!!history?.some(n=>n.player_id===p.id&&n.channel==='email'&&n.status==='accepted');
    let smsEligible=false;
    // A one-time claim text is NOT consent for a repeat reminder.
    if(account&&phone){
     const {data:pref,error:prefError}=await db.from('notification_preferences').select('phone_e164,sms_opted_in,sms_opted_out_at').eq('user_id',account.id).maybeSingle();
     const {data:channel,error:channelError}=await db.from('player_announcement_preferences').select('sms_opt_in').eq('user_id',account.id).maybeSingle();
     if(prefError||channelError)throw Error('SMS permissions unavailable.');
     smsEligible=pref?.sms_opted_in===true&&!pref.sms_opted_out_at&&pref.phone_e164===phone&&channel?.sms_opt_in===true;
    }
    candidates.push({id:p.id,name:p.full_name,email,phone,emailEligible:priorEmail&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&!emailStatus,smsEligible:smsEligible&&!smsStatus,emailStatus,smsStatus});
   }
  }
  const summary={pending:candidates.length,emailEligible:candidates.filter(p=>p.emailEligible).length,smsEligible:candidates.filter(p=>p.smsEligible).length};
  if(!send)return json({summary,players:candidates.map(({id,name,emailEligible,smsEligible,emailStatus,smsStatus})=>({id,name,emailEligible,smsEligible,emailStatus,smsStatus}))});
  const eligible=candidates.filter(p=>!selected||selected.has(p.id));
  if(eligible.some(p=>p.emailEligible)&&!process.env.RESEND_API_KEY)return json({error:'Email provider unavailable.'},503);
  if(eligible.some(p=>p.smsEligible)&&(!process.env.TWILIO_ACCOUNT_SID||!process.env.TWILIO_AUTH_TOKEN||!process.env.TWILIO_PHONE_NUMBER))return json({error:'SMS provider unavailable.'},503);
  const jobs=eligible.flatMap(p=>(['email','sms'] as const).filter(ch=>ch==='email'?p.emailEligible:p.smsEligible).map(channel=>({p,channel})));
  const results:{playerId:number;channel:string;status:string}[]=[];
  async function deliver({p,channel}:typeof jobs[number]){
   const record=(status:string)=>results.push({playerId:p.id,channel,status});
   // Recheck a known account immediately before sending; refreshed list was loaded for every run.
   const account=users.get(p.email);
   if(account){const {data:{user},error}=await db.auth.admin.getUserById(account.id);if(error||!user||user.email_confirmed_at){record('skipped');return;}}
   if(channel==='sms'){
    if(!account){record('skipped');return;}
    const {data:pref,error}=await db.from('notification_preferences').select('phone_e164,sms_opted_in,sms_opted_out_at').eq('user_id',account.id).maybeSingle();
    const {data:permission,error:permissionError}=await db.from('player_announcement_preferences').select('sms_opt_in').eq('user_id',account.id).maybeSingle();
    if(error||permissionError||!pref?.sms_opted_in||pref.sms_opted_out_at||pref.phone_e164!==p.phone||permission?.sms_opt_in!==true){record('skipped');return;}
   }
   const {error:claimError}=await db.from('player_activation_reminders').insert({player_id:p.id,channel,status:'sending'});
   if(claimError){record(claimError.code==='23505'?'skipped':'failed');return;}
   let status='uncertain',providerId:string|null=null;
   const link='https://www.allinsportsnj.com/?auth=1';
   const first=(p.name||'').trim().split(/\s+/)[0]||'there';
   const message='Hi '+first+'! Thanks for playing with All In Sports. Your player profile is waiting for you. Activate it to access your stats and ratings. Sign in using the email you registered with: '+link;
   try{
    if(channel==='email'){
     const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'all-in-activation-reminder-'+p.id},body:JSON.stringify({from:'All In Sports <noreply@allinsportsnj.com>',to:[p.email],subject:'Activate your All In Sports player profile',text:message}),signal:AbortSignal.timeout(8000)});
     const data=await response.json().catch(()=>({}));if(response.ok&&typeof data.id==='string'){providerId=data.id;status='accepted';}else if(response.status>=400&&response.status<500)status='failed';
    }else{
     const client=twilio(process.env.TWILIO_ACCOUNT_SID!,process.env.TWILIO_AUTH_TOKEN!,{timeout:8000});
     const data=await client.messages.create({from:process.env.TWILIO_PHONE_NUMBER!,to:p.phone!,body:message+' Reply STOP to opt out.'});providerId=data.sid;status='accepted';
    }
   }catch{ /* Never automatically retry an uncertain provider outcome. */ }
   const {error:saveError}=await db.from('player_activation_reminders').update({status,provider_id:providerId,updated_at:new Date().toISOString()}).eq('player_id',p.id).eq('channel',channel);
   record(saveError?'uncertain':status);
  }
  // Bound runtime; the current cohort is small. Remaining recipients stay available in preview.
  for(let i=0;i<Math.min(jobs.length,25);i+=5)await Promise.all(jobs.slice(i,Math.min(i+5,25)).map(deliver));
  return json({summary,results,accepted:results.filter(r=>r.status==='accepted').length,remaining:Math.max(0,jobs.length-25)});
 }catch(e){console.error('Activation reminder failed',e instanceof Error?e.message:'unknown');return json({error:'Unable to complete reminder operation safely.'},503);}
}
export async function GET(request:Request){return run(request,'GET');}
export async function POST(request:Request){return run(request,'POST');}
