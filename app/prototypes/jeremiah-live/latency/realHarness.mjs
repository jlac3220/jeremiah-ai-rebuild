// REAL-provider latency harness for the controlled speech path (assignment
// #81 7383626537). DORMANT: nothing imports this from a route, it reads no
// environment until `authorizePaidBench` is called, and it refuses to make a
// single request unless ALL of these hold:
//  - env JEREMIAH_LIVE_LATENCY_PAID === 'true' (set by the owner for one run);
//  - an owner approval record (PAID_BENCH_REQUIREMENTS) naming the approving
//    comment, the exact models, the owner's unit prices, a hard USD cap, a
//    turn cap and an expiry;
//  - an API key in env (never logged, never returned);
//  - the SHARED cumulative ledger (owner #81 7384207221: one $3 hard cap for
//    the benchmark and the voice preview combined). Every reservation is
//    made against the preview's Redis counters too, so the two can never
//    together exceed $3; the CLI refuses without Upstash/KV access.
// Every call reserves its PESSIMISTIC cost against the cap BEFORE it is sent;
// a call that would cross the cap is never sent. The pilot's ledger, KV and
// routes are not touched. Prompts are the synthetic adult prompts in
// mockProviders.SCENARIOS; no disclosure text is used and no transcript or
// audio is written to disk (only timings and decisions are reported).
import {MOD_CATEGORIES_MAP,TEACHER_SCHEMA,teacherInstructions} from './realShapes.mjs';
import {SHARED_CAP_CENTS,TTS_VOICES} from '../voice/paidApproval.mjs';

export const PAID_BENCH_REQUIREMENTS=Object.freeze({
 env:'JEREMIAH_LIVE_LATENCY_PAID=true and OPENAI_API_KEY, for the single owner-run only',
 approval:{
  approvalRef:'owner comment reference, e.g. "#70 1234567890"',
  approvedBy:'owner',
  maxUsd:'hard cap, at most 3.00 SHARED with the voice preview (estimate for the plan below is about 0.50–1.50)',
  maxTurns:'proposed 120',
  expiresAt:'ISO date-time; the approval stops working after it',
  models:{stt:'whisper-1',moderation:'omni-moderation-latest',teacher:'owner-chosen (e.g. the pilot JEREMIAH_OPENAI_MODEL_FAST value)',tts:'gpt-4o-mini-tts'},
  voice:'marin (owner preference; verify compatibility first, never substitute)',
  pricing:{sttUsdPerMinute:'owner value',moderationUsdPerCall:'owner value (0 if free)',teacherUsdPerMInput:'owner value',teacherUsdPerMOutput:'owner value',ttsUsdPerMinute:'owner value'},
 },
 plan:'2 variants (baseline, allSafe) × [short 5 sessions × 4 turns, complex 5×4, redirect 3×5, interrupted 5×1] = 120 turns, plus 4 prompt-audio fixtures and pre-rendered fixed scripts',
});
const ALLOWED=Object.freeze({stt:['whisper-1'],moderation:['omni-moderation-latest'],tts:['gpt-4o-mini-tts']});
const MODEL_RE=/^[-a-zA-Z0-9._:]{1,100}$/;

export class PaidBenchRefused extends Error{constructor(blockers){super('Paid latency benchmark refused: '+blockers.join(', '));this.code='paid-bench-refused';this.blockers=blockers;}}

export function paidBenchBlockers({approval,env={},now=Date.now(),sharedReserve=null}={}){
 const b=[];
 if(env.JEREMIAH_LIVE_LATENCY_PAID!=='true')b.push('env-flag-off');
 if(!env.OPENAI_API_KEY)b.push('no-api-key');
 if(typeof sharedReserve!=='function')b.push('no-shared-ledger');
 const a=approval;
 if(!a||typeof a!=='object'){b.push('no-owner-approval');return b;}
 if(typeof a.approvalRef!=='string'||!/^#(70|81) \d{6,}$/.test(a.approvalRef))b.push('approval-ref-invalid');
 if(a.approvedBy!=='owner')b.push('not-owner-approved');
 if(!(Number.isFinite(a.maxUsd)&&a.maxUsd>0&&a.maxUsd<=SHARED_CAP_CENTS/100))b.push('cap-invalid');
 if(!(Number.isInteger(a.maxTurns)&&a.maxTurns>0&&a.maxTurns<=200))b.push('turn-cap-invalid');
 if(!(Date.parse(a.expiresAt)>now))b.push('approval-expired');
 const m=a.models||{};
 for(const k of ['stt','moderation','tts'])if(!ALLOWED[k].includes(m[k]))b.push('model-not-allowed:'+k);
 if(typeof m.teacher!=='string'||!MODEL_RE.test(m.teacher))b.push('model-not-allowed:teacher');
 if(!TTS_VOICES.includes(a.voice))b.push('voice-not-approved');
 const p=a.pricing||{};
 for(const k of ['sttUsdPerMinute','moderationUsdPerCall','teacherUsdPerMInput','teacherUsdPerMOutput','ttsUsdPerMinute'])if(!(Number.isFinite(p[k])&&p[k]>=0))b.push('price-missing:'+k);
 return b;
}

// Returns the run context or throws PaidBenchRefused. No request is made here.
export function authorizePaidBench({approval,env=process.env,now=Date.now(),sharedReserve=null}={}){
 const blockers=paidBenchBlockers({approval,env,now,sharedReserve});
 if(blockers.length)throw new PaidBenchRefused(blockers);
 return Object.freeze({approval:Object.freeze({...approval}),apiKey:env.OPENAI_API_KEY,ledger:createLedger(approval,{sharedReserve})});
}

// Local run cap first, then the shared cumulative ledger (async). A refusal
// from either means the request is never sent.
export function createLedger({maxUsd,maxTurns},{sharedReserve=null}={}){
 let reserved=0,turns=0,calls=0;
 return {
  async reserve(usd,what){
   if(!(Number.isFinite(usd)&&usd>=0))throw new PaidBenchRefused(['unpriced-call:'+what]);
   if(reserved+usd>maxUsd)throw new PaidBenchRefused(['cost-cap-reached']);
   // Counted locally BEFORE awaiting, so concurrent calls cannot both pass
   // the local check; rolled back if the shared ledger refuses.
   reserved+=usd;calls++;
   if(sharedReserve){try{await sharedReserve(Math.ceil(usd*1e6));}catch(e){reserved-=usd;calls--;throw new PaidBenchRefused([e?.code==='trial_ceiling'?'shared-cap-reached':'shared-ledger-unavailable']);}}
  },
  turn(){if(turns+1>maxTurns)throw new PaidBenchRefused(['turn-cap-reached']);turns++;},
  state:()=>({reservedUsd:reserved,turns,calls,maxUsd,maxTurns}),
 };
}

// Pessimistic per-call estimates (always rounded UP).
const est={
 sttUsd:(p,ms)=>p.sttUsdPerMinute*Math.max(1,Math.ceil(ms/60000*60))/60*1.1+1e-6,
 ttsUsd:(p,text)=>p.ttsUsdPerMinute*Math.max(0.1,text.length/12/60)*1.5+1e-6, // ~12 chars/s, +50 %
 teacherUsd:(p,inputChars,maxOut)=>(Math.ceil(inputChars/3)*p.teacherUsdPerMInput+maxOut*p.teacherUsdPerMOutput)/1e6*1.2+1e-6,
};

// Providers with the same interface as mockProviders, against the real API.
// `fetcher` is injected (tests pass a fake; nothing here calls global fetch
// unless the authorized CLI passes it).
export function createRealProviders({ctx,fetcher,time,fixtures={},vadHangoverMs=500,base='https://api.openai.com/v1'}){
 if(!ctx?.ledger||!ctx.apiKey)throw new PaidBenchRefused(['not-authorized']);
 if(typeof fetcher!=='function')throw new Error('fetcher required');
 const {approval:a,ledger}=ctx;const p=a.pricing;
 const auth={Authorization:'Bearer '+ctx.apiKey};
 const scriptAudio=new Map();
 async function call(path,init,usd,what){
  await ledger.reserve(usd,what);
  const res=await fetcher(base+path,{...init,headers:{...auth,...(init.headers||{})}});
  if(!res.ok)throw Object.assign(new Error(what+' failed: HTTP '+res.status),{code:'provider-'+res.status});
  return res;
 }
 async function synth(text,{format='pcm',firstChunkOnly=true}={}){
  const res=await call('/audio/speech',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:a.models.tts,voice:a.voice,input:text,response_format:format})},est.ttsUsd(p,text),'tts');
  if(!firstChunkOnly)return new Uint8Array(await res.arrayBuffer());
  const reader=res.body.getReader();const first=await reader.read();
  reader.cancel().catch(()=>{});
  return first.value?.length||0;
 }
 return {
  label:'real-provider',
  scriptCache:null,
  async prerender(texts){for(const t of texts){const t0=time.now();await synth(t,{firstChunkOnly:false});scriptAudio.set(t,time.now()-t0);}},
  // Client VAD is not on this server: emulated as the configured silence
  // hangover after the fixture's known speech end. Reported as emulated.
  async endpoint(){await time.sleep(vadHangoverMs);},
  async transcribe(_text,scenario){
   const audio=fixtures[scenario.name];
   if(!audio)throw new Error('no audio fixture for '+scenario.name);
   const form=new FormData();
   form.append('file',new Blob([audio.wav],{type:'audio/wav'}),'turn.wav');form.append('model',a.models.stt);form.append('language','en');
   const res=await call('/audio/transcriptions',{method:'POST',body:form},est.sttUsd(p,audio.durationMs),'stt');
   const j=await res.json();return typeof j.text==='string'?j.text:'';
  },
  async moderate({text}){
   const res=await call('/moderations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:a.models.moderation,input:text})},p.moderationUsdPerCall+1e-6,'moderation');
   const r=(await res.json())?.results?.[0];
   if(!r||typeof r.flagged!=='boolean')return null;
   const cats=Object.entries(r.categories||{}).filter(([,v])=>v===true).map(([k])=>MOD_CATEGORIES_MAP(k));
   return {flagged:r.flagged,categories:[...new Set(cats)]};
  },
  async generate(req){
   const input=JSON.stringify({question:req.question,standards:req.standards.map(s=>({id:s.id,title:s.title,statement:s.statement,scripture:s.scripture,anchor:s.anchor})),history:req.history});
   const body={model:a.models.teacher,instructions:teacherInstructions,input,max_output_tokens:400,text:{format:{type:'json_schema',name:'jeremiah_live_answer',strict:true,schema:TEACHER_SCHEMA}}};
   const res=await call('/responses',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)},est.teacherUsd(p,input.length+teacherInstructions.length,400),'teacher');
   const j=await res.json();
   const txt=j?.output_text??j?.output?.flatMap(o=>o.content||[]).find(c=>c.type==='output_text')?.text;
   try{return JSON.parse(txt);}catch{return {status:'not_covered',answer:'',standardIds:[]};}
  },
  async ttsFirstBytes(text){await synth(text);},
  async cachedScript(text){if(!scriptAudio.has(text))await synth(text);},
  // No speaker on a server: onset = first bytes. Device onset needs the
  // on-phone measurement (see LATENCY.md).
  async deviceOnset(){},
 };
}
