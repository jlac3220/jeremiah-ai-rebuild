// Jeremiah Live owner-trial route handler (assignment #81 7382533372).
// SERVER ONLY, NOT MOUNTED. This file is deliberately outside app/api/, so no
// Vercel route exists and no preview or production deployment can serve it.
// Mounting it is an owner configuration step that needs independent safety
// review and an approved trial budget (see BLOCKERS.md checklist).
//
// Two independent locks must both be open before a session can start:
//  1. the server gate (liveServerGate): OFF unless the environment carries an
//     explicit owner opt-in, outside production, with a positive budget;
//  2. the broker's own blockers (protocol, store, provider, safety layer, pre-playback authorization, auth).
// With the gate off, every action answers 404 and nothing else runs.

export const LIVE_GATE_OPT_IN='owner-approved-trial';
export function liveServerGate(env={}){
 const reasons=[];
 if(env.JEREMIAH_LIVE_OWNER_TRIAL!==LIVE_GATE_OPT_IN)reasons.push('gate-off');
 if(env.VERCEL_ENV==='production')reasons.push('production');
 const budget=Number(env.JEREMIAH_LIVE_BUDGET_CENTS);
 if(!Number.isSafeInteger(budget)||budget<=0)reasons.push('no-budget');
 return Object.freeze({enabled:reasons.length===0,reasons:Object.freeze(reasons),budgetCents:reasons.length?0:budget});
}

const MAX_BODY_CHARS=70000;
const json=(status,body)=>({status,body});
export function createLiveRouteHandler({gate,broker}={}){
 return async function handle({method,body,request}={}){
  if(gate?.enabled!==true||!broker)return json(404,{error:'Not found'});
  if(method!=='POST')return json(405,{error:'Method not allowed'});
  let input=body;
  if(typeof body==='string'){if(body.length>MAX_BODY_CHARS)return json(413,{error:'Too large'});try{input=JSON.parse(body);}catch{return json(400,{error:'Invalid JSON'});}}
  if(!input||typeof input!=='object')return json(400,{error:'Invalid request'});
  const out=r=>json(r.status,r.ok?Object.fromEntries(Object.entries(r).filter(([k])=>k!=='status')):{ok:false,reason:r.reason});
  switch(input.action){
   case 'status':{
    // Owner-only; never reveals blockers to anyone else.
    if(!(await broker.isOwner(request)))return json(403,{ok:false,reason:'owner-only'});
    const blockers=broker.blockers();
    return json(200,{ok:true,available:blockers.length===0,blockers});
   }
   case 'open':return out(await broker.openSession({request,sdp:input.sdp,context:{mode:'conversation'}}));
   case 'end':return out(await broker.hangup({request,sessionRef:input.sessionRef,reason:'user-ended'}));
   default:return json(400,{ok:false,reason:'unknown-action'});
  }
 };
}
