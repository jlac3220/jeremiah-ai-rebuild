// Controlled, text-approved speech path: one instrumented session
// (assignment #81 7383626537). Learner audio -> endpoint -> final transcript
// -> turn authorizer (unchanged safety pipeline) -> speech channel (unchanged
// pre-playback gate) -> TTS -> audio onset, with a monotonic timestamp at
// every stage. Providers are injected: MOCK (mockProviders.mjs, virtual
// time) or REAL (realHarness.mjs, owner-approved paid run only).
//
// Latency variants. Each keeps the pre-playback authorization exactly as it
// is: nothing plays unless the speech channel redeems an authorization for
// that exact text, for the current, uninterrupted turn.
//  - scriptAudioCache: fixed scripts (redirect, referrals, identity) are
//    pre-rendered once. Their text is fixed and reviewed, so cached audio
//    is the same approved text.
//  - parallelInputModeration: the teacher starts alongside input moderation
//    (turnAuthorizer config). Decisions are identical; a flagged turn wastes
//    one teacher call.
//  - ttsPrefetch: after deterministic validation, TTS is PREPARED while
//    output moderation runs. Prepared audio sits in the sink's buffer and is
//    only emitted by play(), which only the speech channel calls after
//    redeeming the authorization. A denied answer's audio is discarded.
// NOT offered: streaming a teaching answer sentence by sentence before the
// whole answer is validated and moderated (that would play unapproved text).
import {createTurnAuthorizer} from '../safety/turnAuthorizer.mjs';
import {createSpeechChannel} from '../safety/speechChannel.mjs';
import {FIXED_TEXTS} from '../safety/scripts.mjs';
import {createStageRecord,STEP_STAGE} from './stages.mjs';

export const VARIANTS=Object.freeze({
 baseline:Object.freeze({parallelInputModeration:false,ttsPrefetch:false,scriptAudioCache:false}),
 scriptCache:Object.freeze({parallelInputModeration:false,ttsPrefetch:false,scriptAudioCache:true}),
 parallelModeration:Object.freeze({parallelInputModeration:true,ttsPrefetch:false,scriptAudioCache:false}),
 ttsPrefetch:Object.freeze({parallelInputModeration:false,ttsPrefetch:true,scriptAudioCache:false}),
 allSafe:Object.freeze({parallelInputModeration:true,ttsPrefetch:true,scriptAudioCache:true}),
 // The paid real-provider run uses this instead of allSafe: every safe
 // optimization EXCEPT the speculative teacher call (Codex #97 7385937288
 // finding 5: no paid teacher generation before input moderation clears).
 allSafeSequential:Object.freeze({parallelInputModeration:false,ttsPrefetch:true,scriptAudioCache:true}),
});

// Audio sink for measurement. prepare() may synthesize ahead; only play()
// emits audio; stop() silences and invalidates anything in flight.
export function createBenchSink({providers,time}){
 const prepared=new Map();let epoch=0;let rec=null;
 const emitted=[],preparedTexts=[];
 return {
  emitted,preparedTexts,
  setRecord(r){rec=r;},
  prepare(text){
   if(prepared.has(text))return;
   preparedTexts.push(text);
   const p=providers.ttsFirstBytes(text);p.catch(()=>{});prepared.set(text,p);
  },
  async play({text,captions,turnId}){
   const my=++epoch;
   if(FIXED_TEXTS.has(text)&&providers.scriptCache?.has(text))await providers.cachedScript(text);
   else if(prepared.has(text))await prepared.get(text);
   else await providers.ttsFirstBytes(text);
   prepared.delete(text);
   if(my!==epoch)return; // stopped before the first bytes arrived
   rec?.mark('ttsFirstBytes',time.now());
   await providers.deviceOnset();
   if(my!==epoch)return; // stopped before sound began
   rec?.mark('audioOnset',time.now());
   emitted.push({text,captions,turnId,at:time.now()});
  },
  stop(){epoch++;prepared.clear();},
 };
}

export function createControlledSession({providers,time,variant=VARIANTS.baseline,corpus,sessionId='bench-session',source}){
 let rec=null;
 const sink=createBenchSink({providers,time});
 if(variant.scriptAudioCache)providers.scriptCache=new Set(FIXED_TEXTS);
 const authorizer=createTurnAuthorizer({sessionId,corpus,audience:'adult',
  moderate:req=>providers.moderate(req),
  generate:req=>providers.generate(req),
  clock:time.now,now:time.now,setTimer:time.setTimer,clearTimer:time.clearTimer,
  config:{parallelInputModeration:variant.parallelInputModeration===true},
  onStage:e=>{const st=STEP_STAGE[e.step];if(st&&rec)rec.mark(st,e.t);},
  onCandidate:({text})=>{if(variant.ttsPrefetch)sink.prepare(text);},
 });
 const channel=createSpeechChannel({authorizer,sink,clock:time.now});
 let turnId=0,turns=0;

 // scenario: {name, transcript, speechMs, interruptAfterEndpointMs?}
 async function runTurn(scenario,{variantName='custom'}={}){
  const id=++turnId;
  rec=createStageRecord({turnId:id,scenario:scenario.name,variant:variantName,cold:turns===0,source});
  sink.setRecord(rec);turns++;
  channel.beginTurn(id);                       // learner starts speaking
  await time.sleep(scenario.speechMs||0);
  rec.mark('speechEnd',time.now());
  await providers.endpoint(scenario);
  rec.mark('endpoint',time.now());
  let bargeIn=null;
  if(Number.isFinite(scenario.interruptAfterEndpointMs)){
   time.setTimer(()=>{bargeIn={at:time.now(),emittedBefore:sink.emitted.length};turnId++;channel.beginTurn(turnId);},scenario.interruptAfterEndpointMs);
  }
  const transcript=await providers.transcribe(scenario.transcript,scenario);
  rec.mark('finalTranscript',time.now());
  const decision=await authorizer.authorizeTurn({turnId:id,transcript,final:true});
  rec.decision=decision.decision;
  if(decision.authorization)rec.mark('authorized',time.now());
  const before=sink.emitted.length;
  const out=await channel.deliver(decision);
  rec.played=out.played&&sink.emitted.length>before;
  rec.dropped=out.played?null:out.reason;
  if(bargeIn){
   // The channel stops the sink synchronously inside beginTurn.
   rec.bargeIn={stopLatencyMs:0,playedAfterBargeIn:sink.emitted.slice(bargeIn.emittedBefore).some(e=>e.turnId===id)};
  }
  return rec;
 }
 return {runTurn,authorizer,channel,sink};
}
