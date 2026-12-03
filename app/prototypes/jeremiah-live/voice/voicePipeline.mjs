// Jeremiah Live voice preview: the controlled, text-approved speech path
// (assignment #81 7383683310, building on #96 SAFETY.md "Recommended path").
//
//   learner audio ─► transcriber ─► turn authorizer (#96, unchanged rules:
//   classify → input moderation → pinned retrieval → teacher → validation →
//   output moderation → single-use authorization) ─► speech channel (#96)
//   ─► sink ─► Ash TTS ─► audio + identical captions to the learner.
//
// TTS is reachable ONLY through the speech channel's sink, so only text the
// authorizer approved for the current, uninterrupted turn is ever
// synthesized. There is no path for model audio, partial transcripts or
// unapproved text. Every stage is timestamped on a monotonic clock.
//
// The pipeline itself refuses to run unless the safety layer is accepted
// (owner-reviewed scripts + independent safety acceptance), so no route can
// use it to bypass the release lock.
import {createLiveSafety} from '../safety/liveSafety.mjs';
import {createSpeechChannel} from '../safety/speechChannel.mjs';
import {createStageClock,stageDurations} from './stageClock.mjs';

const hash=async text=>{const {createHash}=await import('node:crypto');return createHash('sha256').update(text).digest('hex');};

export function createVoicePipeline({corpus,transcribe,speak,generate,moderate,review,acceptance,scriptAudio=new Map(),clock=()=>performance.now(),maxTurnLatencyMs=15000,log=()=>{}}={}){
 // Fixed scripts never change, so their audio is cached per warm instance
 // (the caller owns the Map): a redirect, referral or identity line plays
 // with no TTS wait. Only FIXED script text is ever cached.
 const probe=createLiveSafety({corpus,generate,moderate,review,acceptance});
 const blockers=[...probe.blockers];
 if(typeof transcribe!=='function')blockers.push('no-transcriber');
 if(typeof speak!=='function')blockers.push('no-speaker');

 // Per-request safety with instrumented model calls. A fresh layer per
 // request keeps concurrent requests' timings apart.
 function instrumented(stages){
  return createLiveSafety({corpus,review,acceptance,
   moderate:async args=>{try{return await moderate(args);}finally{stages.mark(args.stage==='output'?'outputModerationEnd':'inputModerationEnd');}},
   generate:async args=>{stages.mark('retrievalEnd');try{return await generate(args);}finally{stages.mark('teacherEnd');}},
  });
 }
 function sinkFor(stages,out){
  return {
   async play({text,captions,turnId}){
    stages.mark('ttsRequest');
    const key=out.fixed?await hash(text):null;
    let audio=key&&scriptAudio.get(key);
    if(audio){stages.mark('ttsFirstBytes');out.cache='hit';}
    else{
     // TTS failure: the approved text is still shown as captions (it was
     // authorized), so a safety referral is never lost; no audio plays.
     try{audio=await speak({text,onFirstBytes:()=>stages.mark('ttsFirstBytes')});}
     catch(e){out.ttsError=/^[a-z_]{1,40}$/.test(String(e?.code))?String(e.code):'tts_failed';audio=null;}
     if(key&&audio){scriptAudio.set(key,audio);out.cache='miss';}
    }
    if(audio)stages.mark('ttsComplete');
    out.played={text,captions,turnId,audio};
   },
   stop(){},
  };
 }
 async function speakDecision(authorizer,decision,stages,turnId){
  const out={fixed:decision.speech?.source==='fixed',played:null,cache:null,ttsError:null};
  const channel=createSpeechChannel({authorizer,sink:sinkFor(stages,out),maxTurnLatencyMs,clock,log});
  if(turnId>0)channel.beginTurn(turnId);
  const r=await channel.deliver(decision);
  return {...out,delivered:r.played,dropReason:r.played?null:r.reason};
 }
 function result({decision,authorizer,stages,spoken,heard}){
  stages.mark('responseReady');
  const marks=stages.snapshot();
  return {
   turnId:decision.turnId,decision:decision.decision,
   captions:spoken.played?.captions??null,
   audio:spoken.played?.audio??null,
   speechSource:decision.speech?.source??null,scriptId:decision.speech?.scriptId??null,
   sources:decision.sources.map(s=>s.id),
   // Model/deterministic step names and outcomes only (no text).
   trace:decision.trace.map(t=>({step:t.step,kind:t.kind,result:t.result})),
   heard,
   timing:{clock:'server-monotonic-ms-since-endpoint',marks,durations:stageDurations(marks),scriptCache:spoken.cache,dropped:spoken.dropReason,ttsError:spoken.ttsError},
   state:authorizer.snapshot(),
  };
 }

 return Object.freeze({
  blockers:Object.freeze(blockers),ready:blockers.length===0,
  // Session start: the fixed AI-identity notice, before any conversation.
  async open({sessionId}){
   if(blockers.length)throw Object.assign(new Error('blocked'),{code:'blocked',blockers});
   const stages=createStageClock(clock);
   const authorizer=probe.restoreSession(sessionId,null);
   const decision=authorizer.openingNotice();
   stages.mark('authorized');
   const spoken=await speakDecision(authorizer,decision,stages,0);
   return result({decision,authorizer,stages,spoken,heard:null});
  },
  // One final learner turn. `state` comes from the verified session token.
  async turn({sessionId,state,turnId,audio,type}){
   if(blockers.length)throw Object.assign(new Error('blocked'),{code:'blocked',blockers});
   const stages=createStageClock(clock);
   const transcript=await transcribe({audio,type});
   stages.mark('transcriptFinal');
   const safety=instrumented(stages);
   const authorizer=safety.restoreSession(sessionId,state);
   authorizer.beginTurn(turnId);
   const decision=await authorizer.authorizeTurn({turnId,transcript,final:true});
   stages.mark('authorized');
   const spoken=await speakDecision(authorizer,decision,stages,turnId);
   // A disclosure is never echoed back or kept (#70 7382680483).
   const heard=decision.decision==='safety'||decision.decision==='safety-continue'?null:transcript;
   return result({decision,authorizer,stages,spoken,heard});
  },
 });
}
