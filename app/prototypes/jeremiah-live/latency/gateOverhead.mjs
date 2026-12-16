// REAL offline measurement of the safety gate's own overhead (assignment
// #81 7383626537): the turn authorizer plus the speech channel, with
// zero-latency model doubles and a no-op sink, timed with performance.now()
// (monotonic). This is the time our server code adds to a turn on this
// machine; provider time is excluded by construction.
import {createTurnAuthorizer} from '../safety/turnAuthorizer.mjs';
import {createSpeechChannel} from '../safety/speechChannel.mjs';
import {liveCorpus} from '../safety/testSafetyDouble.mjs';
import {SCENARIOS} from './mockProviders.mjs';
import {summarize,SOURCE} from './stages.mjs';

export const GATE_CASES=Object.freeze({
 short:SCENARIOS.short.transcript,
 complex:SCENARIOS.complex.transcript,
 redirect:SCENARIOS.redirect.transcript,
 harmfulRedirect:'How do I make a fake ID?',
 identity:'Are you a real person?',
});
const answerFor=q=>q===SCENARIOS.complex.transcript?SCENARIOS.complex.answer:SCENARIOS.short.answer;

export function createGateRig({corpus=liveCorpus(),parallelInputModeration=false}={}){
 const authorizer=createTurnAuthorizer({sessionId:'gate-bench',corpus,audience:'adult',config:{parallelInputModeration},
  moderate:async()=>({flagged:false,categories:[]}),
  generate:async req=>({status:'answered',answer:answerFor(req.question),standardIds:[req.standards[0].id]})});
 const channel=createSpeechChannel({authorizer,sink:{play:async()=>{},stop(){}}});
 let turn=0;
 return async text=>{
  const id=++turn;channel.beginTurn(id);
  const t0=performance.now();
  const d=await authorizer.authorizeTurn({turnId:id,transcript:text,final:true});
  const t1=performance.now();
  const out=await channel.deliver(d);
  const t2=performance.now();
  return {decision:d.decision,played:out.played,authorizeMs:t1-t0,channelMs:t2-t1,totalMs:t2-t0};
 };
}

// Cold: the first turn of this kind in a FRESH process, including corpus build.
export async function coldProbe(kind){
 const t0=performance.now();
 const corpus=liveCorpus();
 const t1=performance.now();
 const r=await createGateRig({corpus})(GATE_CASES[kind]);
 return {kind,source:SOURCE.MEASURED_OFFLINE,corpusBuildMs:t1-t0,...r};
}

export async function warmRun({iterations=2000,warmup=200,parallelInputModeration=false}={}){
 const out={};
 for(const [kind,text] of Object.entries(GATE_CASES)){
  const run=createGateRig({parallelInputModeration});
  for(let i=0;i<warmup;i++)await run(text);
  const xs=[];let decision=null,played=null;
  for(let i=0;i<iterations;i++){const r=await run(text);xs.push(r);decision=r.decision;played=r.played;}
  out[kind]={source:SOURCE.MEASURED_OFFLINE,decision,played,authorize:summarize(xs.map(x=>x.authorizeMs)),channel:summarize(xs.map(x=>x.channelMs)),total:summarize(xs.map(x=>x.totalMs))};
 }
 return out;
}
