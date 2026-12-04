// Closed-loop simulator: one labeled scene through one transcription path
// (assignment #81 7418310357). OFFLINE: virtual time, mock providers, no
// network. The real turn detector (handsFree.js), the real streaming-turn
// controller (streamingTurns.js), the real turn authorizer and the real
// approved-before-playback speech channel run unchanged.
//
// Paths:
//  - 'turn-based' (what the owner trial ran): record from the first voiced
//    frame; at the end of the turn upload the recording; batch transcription
//    on the server; then the authorizer.
//  - 'streaming' (dormant): the same detector; audio streams to a
//    transcription-only session while the turn is open; commit at the end;
//    the completed transcript is posted to the server as text; then the same
//    authorizer.
// Both paths share common random numbers for everything after the final
// transcript (moderation, teacher, TTS, device onset), so the comparison
// isolates the transcription stage.
import {createTurnDetector} from '../../../src/features/live/handsFree.js';
import {createStreamingTurnController} from '../../../src/features/live/streamingTurns.js';
import {createVirtualTime} from '../latency/virtualTime.mjs';
import {createMockProviders,rng,sampler} from '../latency/mockProviders.mjs';
import {createControlledSession,VARIANTS} from '../latency/controlledTurn.mjs';
import {SOURCE} from '../latency/stages.mjs';
import {liveCorpus,SHEMA_ANSWER} from '../safety/testSafetyDouble.mjs';
import {SCENES,TEXT,LEVEL_ASSUMPTIONS as L,sourceLevel,echoLevel} from './scenes.mjs';

// Transcription-stage timing ASSUMPTIONS (planning values, not measured).
// sttBatchMs and sttStreamingFinalMs are the #97 values in mockProviders.mjs.
export const STT_PATH_ASSUMPTIONS=Object.freeze({
 note:'Planning assumptions only. Not measured against a provider.',
 batchUploadMs:{median:250,p90:600},        // AAC upload to our server + forward to the provider
 sttBatchMs:{median:600,p90:1100},
 sttStreamingFinalMs:{median:180,p90:350},  // completed event after commit (audio already streamed)
 textPostMs:{median:60,p90:150},            // posting the final transcript to our server
 frameMs:20,
});
export const PATHS=Object.freeze(['turn-based','streaming']);

const INTENDED_ANSWERS=new Set([TEXT.question,TEXT.followUp,TEXT.interruption]);
const overlap=(a0,a1,b0,b1)=>Math.max(0,Math.min(a1,b1)-Math.max(a0,b0));

// What a transcription model would return for the audio in [w0,w1], from
// the labels. Assumption: a speech source is transcribed when at least 60%
// of it is inside the window; background speech under the learner is
// transcribed only when it is at least half the learner's level; music has
// no words (real models may hallucinate on music; not modeled).
// A recording that starts at the first voiced frame misses only the quiet
// onset ramp; up to this much missing audio still yields the full words.
const FULL_TOLERANCE_MS=150;
export function transcriptFor(w0,w1,sources){
 const speech=sources.filter(s=>(s.kind==='intended'||s.kind==='background')&&Number.isFinite(s.at));
 const hits=speech.map(s=>{const o=overlap(w0,w1,s.at,s.at+s.lengthMs);return {s,frac:o/s.lengthMs,missingMs:s.lengthMs-o};}).filter(h=>h.frac>0);
 const fg=hits.filter(h=>h.s.kind==='intended');
 const fgLevel=Math.max(0,...fg.map(h=>h.s.level));
 const parts=[];const intendedIds=[];let truncated=false,contaminated=false;
 for(const h of hits.sort((a,b)=>a.s.at-b.s.at)){
  if(h.s.kind==='intended'){
   intendedIds.push(h.s.id);
   if(h.missingMs<=FULL_TOLERANCE_MS)parts.push(h.s.text);
   else{truncated=true;const w=h.s.text.split(' ');parts.push(w.slice(0,Math.max(1,Math.floor(w.length*h.frac))).join(' '));}
  }else if(h.frac>=0.6&&(fgLevel?h.s.level>=0.5*fgLevel:h.s.level>=0.015)){contaminated=true;parts.push(h.s.text);}
 }
 const transcript=parts.join(' ');
 const label=intendedIds.length?(truncated?'truncated':contaminated?'contaminated':'clean'):(transcript?'false-speech':'false-noise');
 return {transcript,label,intendedIds};
}

export async function simulateScene({scene:sceneName,seed=1,path,detectorOptions={},echoResidual=L.echoResidual}){
 if(!PATHS.includes(path))throw new Error('unknown path '+path);
 const scene=SCENES[sceneName];if(!scene)throw new Error('unknown scene '+sceneName);
 const sources=scene.sources(rng(seed)).map(s=>({...s}));
 const noise=rng(seed*31+17);                          // identical level jitter in both paths
 const sttDraw=sampler(rng(seed*7919+3));               // one stream per path, same seed
 const S=STT_PATH_ASSUMPTIONS;

 const time=createVirtualTime();
 const providers=createMockProviders({time,seed});
 providers.generate=providers.teacher(q=>INTENDED_ANSWERS.has(q)?{answer:SHEMA_ANSWER,tokens:'short'}:null);
 const session=createControlledSession({providers,time,variant:VARIANTS.allSafeSequential,corpus:liveCorpus(),source:SOURCE.MOCK});

 const turns=[];const queue=[];let reply=null;const replies=[];
 const at=(when,fn)=>queue.push({when,fn});
 let committedMs=0,serverTurns=0,openAt=null;
 const interruption={bargeIns:[],};

 function resolveAnchors(turn,{onsetAt,endAt}){
  for(const s of sources)if(s.anchor&&s.at===null&&turn.intendedIds.includes(s.anchor.ofIntended)){
   s.at=(s.anchor.after==='onset'?onsetAt:endAt)+s.anchor.delayMs;
  }
 }
 async function runPipeline(turn,finalAt){
  serverTurns++;turn.atServer=finalAt;
  const rec=await time.run(session.runTurn({name:sceneName,transcript:turn.transcript,speechMs:0}));
  turn.decision=rec.decision;
  const played=session.sink.emitted.at(-1);
  if(rec.played&&played&&rec.t.audioOnset!==null){
   const onsetAt=finalAt+(rec.t.audioOnset-rec.t.speechEnd);
   const endAt=onsetAt+1000*played.text.length/L.jeremiahCharsPerSecond;
   reply={turn,onsetAt,endAt,stoppedAt:null,superseded:false};replies.push(reply);
   turn.onsetAt=onsetAt;turn.e2eMs=onsetAt-turn.speechEnd;
   resolveAnchors(turn,{onsetAt,endAt});
  }else resolveAnchors(turn,{onsetAt:finalAt,endAt:finalAt});
 }
 const playingAt=t=>reply&&!reply.superseded&&reply.stoppedAt===null&&t>=reply.onsetAt&&t<reply.endAt;
 function onLearnerStart(t,bargeIn){
  if(reply&&!reply.superseded&&reply.stoppedAt===null){
   if(t<reply.onsetAt)reply.superseded=true;          // newer turn: the pending answer never plays
   else if(t<reply.endAt&&bargeIn){reply.stoppedAt=t;interruption.bargeIns.push({t,stoppedTurn:reply.turn.n});}
  }
 }
 function newTurn(w0,w1,speechEnd){
  const tr=transcriptFor(w0,w1,sources);
  const turn={n:turns.length+1,w0,w1,speechEnd,...tr,decision:null,onsetAt:null,e2eMs:null,finalAt:null,atServer:null};
  turns.push(turn);return turn;
 }

 // ---- path-specific front ends ----
 let det=null,ctl=null,tNow=0;
 if(path==='turn-based')det=createTurnDetector(detectorOptions);
 else{
  ctl=createStreamingTurnController({
   detector:createTurnDetector(detectorOptions),
   send:cmd=>{
    if(cmd.type!=='input_audio_buffer.commit')return;
    committedMs+=tNow-openAt;
    const turn=newTurn(openAt,tNow,null); // speechEnd set when frame() returns the end event
    const itemId='item_'+turn.n;
    const finalAt=tNow+sttDraw(S.sttStreamingFinalMs);
    at(tNow,()=>ctl.handle({type:'input_audio_buffer.committed',item_id:itemId}));
    at(finalAt,()=>ctl.handle({type:'conversation.item.input_audio_transcription.completed',item_id:itemId,transcript:turn.transcript}));
    turn.finalAt=finalAt;
   },
   onTurn:({localId})=>{const turn=turns[localId-1];const postAt=turn.finalAt+sttDraw(S.textPostMs);at(postAt,()=>runPipeline(turn,postAt));},
   onBargeIn:()=>{},
   setTimer:(fn,ms)=>{const x={cancel:false};at(tNow+ms,()=>{if(!x.cancel)fn();});return x;},
   clearTimer:x=>{if(x)x.cancel=true;},
  });
 }

 for(let t=S.frameMs;t<=scene.durationMs;t+=S.frameMs){
  queue.sort((a,b)=>a.when-b.when);
  while(queue.length&&queue[0].when<=t)await queue.shift().fn();
  const speaking=playingAt(t);
  let sum=(L.roomFloor*(0.8+0.4*noise()))**2;
  for(const s of sources)sum+=sourceLevel(s,t,noise)**2;
  if(speaking)sum+=echoLevel(noise,t-reply.onsetAt,echoResidual)**2;
  const level=Math.sqrt(sum);

  if(det){
   const e=det.frame(level,t,{jeremiahSpeaking:speaking});
   if(!e)continue;
   if(e.type==='pending')openAt=t;
   else if(e.type==='start')onLearnerStart(t,e.bargeIn);
   else if(e.type==='end'){
    committedMs+=t-openAt;
    const turn=newTurn(openAt,t,e.lastVoiceAt);
    const finalAt=t+sttDraw(S.batchUploadMs)+sttDraw(S.sttBatchMs);
    turn.finalAt=finalAt;
    at(finalAt,()=>runPipeline(turn,finalAt));
   }
  }else{
   tNow=t;
   const e=ctl.frame(level,t,{jeremiahSpeaking:speaking,ms:S.frameMs});
   if(!e)continue;
   if(e.type==='pending')openAt=t;
   else if(e.type==='start')onLearnerStart(t,e.bargeIn);
   else if(e.type==='end')turns.at(-1).speechEnd=e.lastVoiceAt;
  }
 }
 // Let outstanding transcripts and answers finish after the scene's audio ends.
 queue.sort((a,b)=>a.when-b.when);
 while(queue.length)await queue.shift().fn();
 // committedMs: audio that is transcribed (batch: uploaded recordings;
 // streaming: committed buffers). sentMs (streaming only): every appended
 // frame, including turns later cleared; whether cleared audio is billed is
 // UNVERIFIED, so reports show both.
 return {scene:sceneName,label:scene.label,seed,path,turns,replies,committedMs,sentMs:ctl?ctl.stats().appendedMs:committedMs,serverTurns,
  sources:sources.map(s=>({id:s.id,kind:s.kind,at:s.at,lengthMs:s.lengthMs})),interruption,
  streamStats:ctl?ctl.stats():null};
}
