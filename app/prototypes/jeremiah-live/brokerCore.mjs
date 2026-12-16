// Jeremiah Live session broker core (issue #91; assignments #81 7381987874, 7382533372).
// SERVER ONLY. No HTTP route imports this file, and it holds no key: every
// dependency (authoriser, durable store, provider client, safety layer) is
// injected. The defaults fail closed:
//  - `enabled` is false unless the caller passes true;
//  - the provider protocol must be verified (protocol.mjs; currently false);
//  - the store must declare itself durable and atomic, and implement every method;
//  - only an authenticated adult owner may open, use or end a session;
//  - spend is reserved up front at the worst-case ACTIVE rate, atomically,
//    before any provider call; uncertain starts and failed hangups keep the
//    reservation until provider-confirmed usage reconciles it; no automatic retry.
//  - termination goes through provider.terminate() (trusted sideband
//    session.close -> session.closed). The SIP-only REST hangup is never used.
//  - settlement is conservative: paused time is billed at the ACTIVE rate
//    until the standby mapping is confirmed, unexplained time at the active
//    rate, and every delegation at its own backend cost.
// Delegation goes ONLY through the session's server-side turn authorizer
// (safety/liveSafety.mjs, assignment #81 7383105978): pinned corpus and
// audience, trusted history, input/output checks, fixed scripts. Slice 3's
// direct forwarding to global Ask Jeremiah retrieval is removed. It never
// grades, scores, changes progress or answers during assessed recall.
// Two more locks (#81 7383105978): the safety layer must be accepted
// (reviewed scripts + independent safety acceptance), and the provider must
// be able to hold model audio until the server authorizes it
// (protocol.prePlaybackAuthorization, false: not documented).
import {buildLiveOffer} from './sessionOffer.mjs';
import {LIVE_PROTOCOL,protocolVerified} from './protocol.mjs';
import {SCRIPTS} from './safety/scripts.mjs';

export const BROKER_DEFAULTS=Object.freeze({
 enabled:false,
 maxSessionSeconds:300,
 maxConcurrentPerOwner:1,
 maxConcurrentGlobal:1,
 activeCentsPerMinute:5,   // $0.05/min active (issue #91)
 standbyCentsPerMinute:2,  // $0.02/min standby
 backendAllowanceCents:12, // our own delegation calls (Ask Jeremiah), billed separately
 delegationCentsEach:1,    // conservative per-delegation backend cost
 pausedBilledAtStandby:false, // UNVERIFIED mapping: bill paused time at the active rate
 providerTimeoutMs:15000,
 hangupTimeoutMs:8000,
 delegationTimeoutMs:12000,
 maxDelegationsPerSession:12,
 maxQuestionChars:600,
});
export const STORE_METHODS=Object.freeze(['reserve','get','activate','close','markUncertain','settle','listExpired','recordDelegation']);
// The fixed, reviewed-script "unavailable" line; never model-written.
export const TEACHER_UNAVAILABLE=SCRIPTS.unavailable.text;
const ASSESSED=new Set(['assessed-recall','assessment','exam','recall']);

export function reservationCents(cfg){
 return Math.ceil(cfg.maxSessionSeconds/60*cfg.activeCentsPerMinute)+cfg.backendAllowanceCents;
}
// Settles from provider-confirmed usage only (never from a client timer).
// usage: {seconds, activeSeconds, pausedSeconds} (protocol.readUsage shape).
export function settledCents(usage,cfg,{delegations=0}={}){
 const ok=v=>Number.isFinite(v)&&v>=0;
 if(!usage||!ok(usage.seconds)||!ok(usage.activeSeconds)||!ok(usage.pausedSeconds)||!Number.isInteger(delegations)||delegations<0)return null;
 // Time the provider counted but did not split is billed as active.
 const unexplained=Math.max(0,usage.seconds-usage.activeSeconds-usage.pausedSeconds);
 const pausedRate=cfg.pausedBilledAtStandby===true?cfg.standbyCentsPerMinute:cfg.activeCentsPerMinute;
 return Math.ceil((usage.activeSeconds+unexplained)/60*cfg.activeCentsPerMinute+usage.pausedSeconds/60*pausedRate)+delegations*cfg.delegationCentsEach;
}
const fail=(status,reason)=>({ok:false,status,reason});
function withTimeout(promise,ms,setTimer,clearTimer){
 let id;
 return Promise.race([Promise.resolve(promise).finally(()=>clearTimer(id)),new Promise((_,reject)=>{id=setTimer(()=>reject(Object.assign(new Error('timeout'),{code:'timeout'})),ms);})]);
}
const isAssessed=context=>Boolean(context&&(context.assessed===true||ASSESSED.has(String(context.mode||'').toLowerCase())));

export function createLiveBroker({authorize,store,provider,safety,newRef,onActivated,clock=()=>Date.now(),config={},protocol=LIVE_PROTOCOL,setTimer=(fn,ms)=>setTimeout(fn,ms),clearTimer=id=>clearTimeout(id),log=()=>{}}={}){
 const cfg=Object.freeze({...BROKER_DEFAULTS,...config});
 // Why the broker cannot open a session right now. An empty list is required.
 function blockers(){
  const out=[];
  if(cfg.enabled!==true)out.push('disabled');
  if(!protocolVerified(protocol))out.push('protocol-unverified');
  if(typeof authorize!=='function')out.push('no-authorizer');
  if(!store||store.durable!==true||store.atomic!==true||!STORE_METHODS.every(m=>typeof store[m]==='function'))out.push('store-not-durable-atomic');
  if(typeof provider?.createSession!=='function'||typeof provider?.terminate!=='function')out.push('no-provider');
  if(safety?.accepted!==true||typeof safety?.authorizeDelegation!=='function'||typeof safety?.redeemDelegation!=='function')out.push('safety-not-accepted');
  if(protocol?.prePlaybackAuthorization!==true)out.push('pre-playback-authorization-unavailable');
  if(typeof newRef!=='function')out.push('no-ref-generator');
  if(!(Number.isInteger(cfg.maxSessionSeconds)&&cfg.maxSessionSeconds>=30&&cfg.maxSessionSeconds<=300))out.push('invalid-session-limit');
  if(!(cfg.backendAllowanceCents>=cfg.maxDelegationsPerSession*cfg.delegationCentsEach))out.push('budget-allowance-below-delegation-cap');
  return out;
 }
 const closeReady=()=>typeof authorize==='function'&&store&&STORE_METHODS.every(m=>typeof store[m]==='function')&&typeof provider?.terminate==='function';
 async function principalOf(request){
  try{
   const p=await authorize(request);
   return p&&p.owner===true&&p.adult===true&&typeof p.principalId==='string'&&p.principalId?p.principalId:null;
  }catch{return null;}
 }
 async function ownedRecord(request,sessionRef){
  const principalId=await principalOf(request);
  if(!principalId)return {error:fail(403,'owner-only')};
  if(typeof sessionRef!=='string'||!sessionRef)return {error:fail(404,'unknown-session')};
  let rec;try{rec=await store.get(sessionRef);}catch{return {error:fail(503,'store-unavailable')};}
  // Someone else's session is reported exactly like a missing one.
  if(!rec||rec.principalId!==principalId)return {error:fail(404,'unknown-session')};
  return {rec,principalId};
 }
 async function providerHangup(rec,reason){
  if(!rec.providerSessionId){await store.close(rec.ref,{reason,at:clock()});return true;}
  let result;
  try{result=await withTimeout(Promise.resolve().then(()=>provider.terminate(rec.providerSessionId)),cfg.hangupTimeoutMs,setTimer,clearTimer);}
  catch{result=null;}
  if(result?.ended===true){
   // The provider confirmed the end. Settle now if it also gave full usage;
   // otherwise keep the whole reservation (usage unconfirmed).
   try{await store.close(rec.ref,{reason,at:clock(),usageConfirmed:Boolean(result.usage)});}catch{return false;}
   if(result.usage&&(await reconcile({sessionRef:rec.ref,usage:result.usage})).ok)return true;
   log('live.usage.unconfirmed',{ref:rec.ref,reason});
   return true;
  }
  // Unknown whether the provider stopped billing: keep the reservation and
  // let the watchdog retry; never report this as a clean close.
  try{await store.markUncertain(rec.ref,{reason:'hangup-failed:'+reason,at:clock()});}catch{}
  log('live.hangup.failed',{ref:rec.ref,reason});
  return false;
 }

 async function openSession({request,sdp,context}={}){
  const blocked=blockers();
  if(blocked.length)return {...fail(503,'live-unavailable'),blockers:blocked};
  const principalId=await principalOf(request);
  if(!principalId)return fail(403,'owner-only');
  if(isAssessed(context))return fail(409,'assessment-active');
  let offer;try{offer=buildLiveOffer(sdp);}catch{return fail(400,'invalid-offer');}
  const ref=newRef();
  if(typeof ref!=='string'||ref.length<16)return fail(503,'live-unavailable');
  const now=clock(),expiresAt=now+cfg.maxSessionSeconds*1000,cents=reservationCents(cfg);
  let reservation;
  try{reservation=await store.reserve({ref,principalId,cents,now,expiresAt,maxConcurrentPerOwner:cfg.maxConcurrentPerOwner,maxConcurrentGlobal:cfg.maxConcurrentGlobal});}
  catch{return fail(503,'store-unavailable');}
  if(!reservation?.ok)return fail(reservation?.reason==='budget-exhausted'?402:429,reservation?.reason==='budget-exhausted'?'budget-exhausted':'concurrency-limit');
  const creating=Promise.resolve().then(()=>provider.createSession(offer));
  let created;
  try{created=await withTimeout(creating,cfg.providerTimeoutMs,setTimer,clearTimer);}
  catch(error){
   // The provider may still have created the session: keep the reservation,
   // hang up anything that arrives late, never retry automatically.
   creating.then(late=>{if(late?.providerSessionId)Promise.resolve().then(()=>provider.terminate(late.providerSessionId)).catch(()=>{});},()=>{});
   try{await store.markUncertain(ref,{reason:error?.code==='timeout'?'start-timeout':'start-failed',at:clock()});}catch{}
   return fail(502,'provider-start-uncertain');
  }
  if(typeof created?.providerSessionId!=='string'||!created.providerSessionId||typeof created?.sdp!=='string'||!created.sdp){
   if(created?.providerSessionId)Promise.resolve().then(()=>provider.terminate(created.providerSessionId)).catch(()=>{});
   try{await store.markUncertain(ref,{reason:'start-invalid',at:clock()});}catch{}
   return fail(502,'provider-start-uncertain');
  }
  try{await store.activate(ref,{providerSessionId:created.providerSessionId,at:clock()});}
  catch{
   await providerHangup({ref,providerSessionId:created.providerSessionId},'activation-failed');
   return fail(503,'store-unavailable');
  }
  // Host hook (liveHost.mjs): attach the trusted sideband for this session.
  try{onActivated?.({sessionRef:ref,providerSessionId:created.providerSessionId});}catch{log('live.sideband.attach-failed',{ref});}
  // The browser receives only the opaque server reference and the SDP answer.
  return {ok:true,status:201,sessionRef:ref,sdp:created.sdp,expiresAt};
 }

 async function hangup({request,sessionRef,reason='user-ended'}={}){
  if(!closeReady())return fail(503,'live-unavailable');
  const {rec,error}=await ownedRecord(request,sessionRef);
  if(error)return error;
  if(!['starting','active','uncertain'].includes(rec.state))return {ok:true,status:200,state:rec.state};
  return await providerHangup(rec,String(reason).slice(0,40))?{ok:true,status:200,state:'closed'}:fail(502,'hangup-unconfirmed');
 }

 // Server-internal: called with provider-confirmed usage only.
 async function reconcile({sessionRef,usage}={}){
  if(!closeReady())return fail(503,'live-unavailable');
  let rec;try{rec=await store.get(sessionRef);}catch{return fail(503,'store-unavailable');}
  if(!rec)return fail(404,'unknown-session');
  if(rec.state==='settled')return {ok:true,status:200,state:'settled',cents:rec.settledCents};
  if(['starting','active'].includes(rec.state))return fail(409,'session-still-open');
  const cents=settledCents(usage,cfg,{delegations:Number(rec.delegations)||0});
  if(cents===null)return fail(400,'unconfirmed-usage');
  try{await store.settle(sessionRef,{cents,usage:{seconds:usage.seconds,activeSeconds:usage.activeSeconds,pausedSeconds:usage.pausedSeconds},overrun:cents>rec.reservedCents,at:clock()});}
  catch{return fail(503,'store-unavailable');}
  return {ok:true,status:200,state:'settled',cents,overrun:cents>rec.reservedCents};
 }

 // Expiry watchdog: hang up every session past its server-side deadline and
 // retry uncertain ones. Safe to run repeatedly.
 async function sweepExpired(){
  if(!closeReady())return fail(503,'live-unavailable');
  let due;try{due=await store.listExpired(clock());}catch{return fail(503,'store-unavailable');}
  let closed=0,uncertain=0;
  for(const rec of due||[])(await providerHangup(rec,'expired'))?closed++:uncertain++;
  return {ok:true,status:200,closed,uncertain};
 }

 async function delegate({request,sessionRef,question,history,context}={}){
  const blocked=blockers();
  if(blocked.length)return {...fail(503,'live-unavailable'),blockers:blocked};
  const {rec,error}=await ownedRecord(request,sessionRef);
  if(error)return error;
  return delegateFor(rec,{question,history,context});
 }
 // Server-internal: a delegation request arriving on the TRUSTED sideband
 // for a session this broker opened. No browser request is involved.
 async function delegateTrusted({sessionRef,question,history,context}={}){
  const blocked=blockers();
  if(blocked.length)return {...fail(503,'live-unavailable'),blockers:blocked};
  let rec;try{rec=await store.get(sessionRef);}catch{return fail(503,'store-unavailable');}
  if(!rec)return fail(404,'unknown-session');
  return delegateFor(rec,{question,history,context});
 }
 async function delegateFor(rec,{question,history,context}){
  if(rec.state!=='active'||clock()>=rec.expiresAt)return fail(409,'session-not-active');
  if(isAssessed(context))return fail(409,'assessment-active');
  const q=typeof question==='string'?question.trim():'';
  if(!q||q.length>cfg.maxQuestionChars)return fail(400,'invalid-question');
  let allowed;try{allowed=await store.recordDelegation(rec.ref,{max:cfg.maxDelegationsPerSession});}catch{return fail(503,'store-unavailable');}
  if(!allowed)return fail(429,'delegation-limit');
  return askSafely(rec.ref,q);
 }
 // Client-supplied history is ignored: the authorizer keeps its own.
 // DELIVERY REDEEMS (Codex #96 7385802476 finding 1): the authorizer's
 // decision is never turned into plain text until its single-use
 // authorization has been redeemed for exactly that text, for the session's
 // CURRENT turn, before it expires and under the current assessment state
 // (safety.redeemDelegation -> turnAuthorizer.redeem). A decision that cannot
 // be redeemed becomes the fixed "unavailable" line. This is the last step
 // before the result leaves the broker for the relay formatter or the route.
 const UNAVAILABLE=Object.freeze({status:'unavailable',answer:TEACHER_UNAVAILABLE,sources:[]});
 async function askSafely(sessionRef,q){
  let d;
  try{d=await withTimeout(Promise.resolve().then(()=>safety.authorizeDelegation({sessionRef,question:q})),cfg.delegationTimeoutMs,setTimer,clearTimer);}
  catch{return {ok:true,status:200,result:UNAVAILABLE};}
  if(!d?.speech)return {ok:true,status:200,result:{status:'silent',answer:'',sources:[]}};
  let redeemed=null;
  try{redeemed=safety.redeemDelegation({sessionRef,decision:d});}catch{redeemed=null;}
  if(!redeemed||typeof redeemed.text!=='string'||redeemed.text!==d.speech.text){log('live.delegation.unredeemed',{ref:sessionRef});return {ok:true,status:200,result:UNAVAILABLE};}
  if(d.decision==='teach'&&d.speech.source==='validated')return {ok:true,status:200,result:{status:'answered',answer:redeemed.text,sources:d.sources.map(x=>({id:x.id,title:x.title}))}};
  // Every other outcome is a fixed script, never doctrine.
  return {ok:true,status:200,result:{status:'fixed',answer:redeemed.text,sources:[]}};
 }

 // Server-internal: the trusted sideband saw the provider end the session
 // (session.closed). Closes the record and settles if usage is complete;
 // otherwise the whole reservation stays committed. Idempotent.
 async function providerEnded({sessionRef,usage}={}){
  if(!closeReady())return fail(503,'live-unavailable');
  let rec;try{rec=await store.get(sessionRef);}catch{return fail(503,'store-unavailable');}
  if(!rec)return fail(404,'unknown-session');
  if(['starting','active','uncertain'].includes(rec.state)){
   try{await store.close(sessionRef,{reason:'provider-closed',at:clock(),usageConfirmed:Boolean(usage)});}catch{return fail(503,'store-unavailable');}
  }
  if(!usage){log('live.usage.unconfirmed',{ref:sessionRef,reason:'provider-closed'});return {ok:true,status:200,state:'closed'};}
  return reconcile({sessionRef,usage});
 }
 const isOwner=async request=>Boolean(await principalOf(request));
 return Object.freeze({openSession,hangup,reconcile,sweepExpired,delegate,delegateTrusted,providerEnded,isOwner,blockers,config:cfg});
}

// Only the teaching answer crosses back to the voice session: no verdicts,
// scores, progress, mastery or navigation, whatever the service returns.
export function sanitizeTeacherResult(raw){
 if(raw?.status!=='answered'||typeof raw.answer!=='string'||!raw.answer.trim())
  return {status:raw?.status==='not_covered'?'not_covered':'unavailable',answer:raw?.status==='not_covered'&&typeof raw.answer==='string'?raw.answer.slice(0,400):TEACHER_UNAVAILABLE,sources:[]};
 const sources=(Array.isArray(raw.sources)?raw.sources:[]).filter(s=>typeof s?.id==='string').slice(0,3).map(s=>({id:s.id,title:String(s.title||'').slice(0,160)}));
 if(!sources.length)return {status:'unavailable',answer:TEACHER_UNAVAILABLE,sources:[]};
 return {status:'answered',answer:raw.answer.replace(/<[^>]*>/g,'').slice(0,1600),sources};
}
