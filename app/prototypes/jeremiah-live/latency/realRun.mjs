// Orchestrates the owner-approved real-provider run (#81 7383626537).
// Requires a context from authorizePaidBench(); see realHarness.mjs.
import {createRealProviders} from './realHarness.mjs';
import {createControlledSession,VARIANTS} from './controlledTurn.mjs';
import {SCENARIOS} from './mockProviders.mjs';
import {summarize,totalMs,stageDurations,STAGES,SOURCE} from './stages.mjs';
import {FIXED_TEXTS} from '../safety/scripts.mjs';
import {liveCorpus} from '../safety/testSafetyDouble.mjs';

export const REAL_PLAN=Object.freeze({
 variants:['baseline','allSafe'],
 scenarios:{short:{sessions:5,turns:4},complex:{sessions:5,turns:4},redirect:{sessions:3,turns:5},interrupted:{sessions:5,turns:1}},
});
// PCM16 WAV: duration of the spoken part (last frame above an energy floor).
export function wavSpeech(bytes){
 const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 let off=12,rate=24000,dataOff=-1,dataLen=0;
 while(off+8<=bytes.length){const id=String.fromCharCode(...bytes.subarray(off,off+4));const len=dv.getUint32(off+4,true);
  if(id==='fmt ')rate=dv.getUint32(off+12,true);if(id==='data'){dataOff=off+8;dataLen=Math.min(len,bytes.length-dataOff);break;}off+=8+len+(len&1);}
 if(dataOff<0)throw new Error('not a PCM WAV');
 const n=Math.floor(dataLen/2),frame=Math.max(1,Math.round(rate*0.02));let last=0;
 for(let i=0;i<n;i+=frame){let e=0;const end=Math.min(n,i+frame);for(let j=i;j<end;j++){const s=dv.getInt16(dataOff+2*j,true);e+=s*s;}if(Math.sqrt(e/(end-i))>500)last=end;}
 return {durationMs:n/rate*1000,speechMs:last/rate*1000};
}

export async function runRealBenchmark({ctx,fetcher,time,plan=REAL_PLAN,log=()=>{}}){
 const corpus=liveCorpus();
 // Prompt-audio fixtures (synthetic adult prompts, kept in memory only).
 const fixtures={};
 for(const [name,sc] of Object.entries(SCENARIOS)){
  if(!plan.scenarios[name])continue;
  const wav=await synthWav(ctx,fetcher,sc.transcript);
  fixtures[name]={wav,...wavSpeech(wav)};
 }
 const providers=createRealProviders({ctx,fetcher,time,fixtures});
 if(plan.variants.some(v=>VARIANTS[v].scriptAudioCache))await providers.prerender([...FIXED_TEXTS]);
 const records=[];
 for(const variantName of plan.variants)for(const [name,{sessions,turns}] of Object.entries(plan.scenarios)){
  for(let s=0;s<sessions;s++){
   const session=createControlledSession({providers:{...providers,scriptCache:null},time,variant:VARIANTS[variantName],corpus,source:SOURCE.REAL,sessionId:'real-bench-'+variantName+'-'+name+'-'+s});
   for(let t=0;t<turns;t++){
    ctx.ledger.turn();
    const sc=SCENARIOS[name];
    const r=await session.runTurn({...sc,name,speechMs:fixtures[name].speechMs},{variantName});
    // Keep timings and the decision only; the transcript is not retained.
    records.push({variant:variantName,scenario:name,cold:r.cold,decision:r.decision,played:r.played,t:{...r.t},bargeIn:r.bargeIn||null,source:r.source});
    log(variantName+' '+name+' '+(r.cold?'cold':'warm')+' '+r.decision+' '+(totalMs(r)??'—'));
   }
  }
 }
 const rows=[];
 for(const variant of plan.variants)for(const scenario of Object.keys(plan.scenarios))for(const cold of [true,false]){
  const sel=records.filter(r=>r.variant===variant&&r.scenario===scenario&&r.cold===cold);if(!sel.length)continue;
  const stageP50={};for(const st of STAGES.slice(1)){const v=summarize(sel.map(r=>stageDurations(r)[st]));if(v.n)stageP50[st]=v.p50;}
  rows.push({source:SOURCE.REAL,variant,scenario,cold,n:sel.length,decisions:[...new Set(sel.map(r=>r.decision))],total:summarize(sel.map(totalMs)),stageP50});
 }
 return {rows,records,ledger:ctx.ledger.state(),notes:['endpoint = emulated client VAD hangover','audioOnset = first TTS bytes on the server; device onset not measured']};
}
async function synthWav(ctx,fetcher,text){
 const a=ctx.approval;
 await ctx.ledger.reserve(a.pricing.ttsUsdPerMinute*Math.max(0.1,text.length/12/60)*1.5+1e-6,'fixture');
 const res=await fetcher('https://api.openai.com/v1/audio/speech',{method:'POST',headers:{Authorization:'Bearer '+ctx.apiKey,'Content-Type':'application/json'},body:JSON.stringify({model:a.models.tts,voice:a.voice,input:text,response_format:'wav'})});
 if(!res.ok)throw new Error('fixture synthesis failed: HTTP '+res.status);
 return new Uint8Array(await res.arrayBuffer());
}
