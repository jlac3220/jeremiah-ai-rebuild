// Jeremiah Live voice preview: the controlled, text-approved speech path
// (assignment #81 7383683310, building on #96 SAFETY.md "Recommended path").
//
//   learner audio ─► transcriber ─► turn authorizer (#96, unchanged rules:
//   classify → input moderation → pinned retrieval → teacher → validation →
//   output moderation → single-use authorization) ─► speech channel (#96)
//   ─► sink ─► TTS (server-configured voice) ─► audio + identical captions.
//
// TTS is reachable ONLY through the speech channel's sink, so only text the
// authorizer approved for the current, uninterrupted turn is ever
// synthesized. There is no path for model audio, partial transcripts or
// unapproved text. Every stage is timestamped on a monotonic clock.
//
// Streaming (assignment #81 7384207221): with a `stream` writer, the sink
// sends the approved captions first (stream.begin) and then the TTS audio of
// exactly that text as it arrives (stream.chunk). Both happen INSIDE the
// sink, i.e. only after the speech channel redeemed the authorization, so
// there is still no path for unapproved, partial or model-originated speech.
// A decision the channel drops (stale, interrupted, late) never begins.
//
// The pipeline itself refuses to run unless the safety layer is accepted
// (owner-reviewed scripts + independent safety acceptance), so no route can
// use it to bypass the release lock.
import {createLiveSafety} from '../safety/liveSafety.mjs';
import {createSpeechChannel} from '../safety/speechChannel.mjs';
import {createStageClock,stageDurations} from './stageClock.mjs';
import {narrowCorpus,surfaceAssessment} from '../safety/surfaceContext.mjs';

const hash=async text=>{const {createHash}=await import('node:crypto');return createHash('sha256').update(text).digest('hex');};

export function createVoicePipeline({corpus:fullCorpus,transcribe,speak,generate,moderate,review,acceptance,context=null,surface=null,scriptAudio=new Map(),quietSpeech=false,openingGreeting=false,conversationMode=false,clock=()=>performance.now(),maxTurnLatencyMs=15000,log=()=>{}}={}){
 // Surface context (surfaceContext.mjs, #81 7412625248): a lesson or
 // practice session retrieves only its own standards and runs under its
 // assessment hold. The surface was resolved and validated by the route.
 const corpus=surface&&fullCorpus?narrowCorpus(fullCorpus,surface.standardIds):fullCorpus;
 const assessment=surfaceAssessment(surface);
 // Conversation mode (safety/conversation.mjs): Ask only.
 const config={modelScopeReview:surface?.kind==='ask',conversationMode:conversationMode===true&&surface?.kind==='ask'};
 // Fixed scripts never change, so their audio is cached per warm instance
 // (the caller owns the Map): a redirect, referral or identity line plays
 // with no TTS wait. Only FIXED script text is ever cached.
 const probe=createLiveSafety({corpus,generate,moderate,review,acceptance,context,config});
 const blockers=[...probe.blockers];
 if(typeof transcribe!=='function')blockers.push('no-transcriber');
 if(typeof speak!=='function')blockers.push('no-speaker');

 // Per-request safety with instrumented model calls. A fresh layer per
 // request keeps concurrent requests' timings apart.
 function instrumented(stages){
  return createLiveSafety({corpus,review,acceptance,context,config,
   moderate:async args=>{try{return await moderate(args);}finally{stages.mark(args.stage==='output'?'outputModerationEnd':'inputModerationEnd');}},
   generate:async args=>{stages.mark('retrievalEnd');try{return await generate(args);}finally{stages.mark('teacherEnd');}},
  });
 }
 function sinkFor(stages,out,stream){
  return {
   async play({text,captions,turnId}){
    if(out.textOnly||out.quiet){
     out.played={text,captions:turnId===0&&out.quiet?null:captions,audio:null};
     return;
    }
    stages.mark('ttsRequest');
    if(stream)stream.begin({turnId,captions});
    const onChunk=stream?bytes=>stream.chunk(bytes):null;
    const key=out.fixed?await hash(text):null;
    let audio=key&&scriptAudio.get(key);
    if(audio){stages.mark('ttsFirstBytes');out.cache='hit';if(onChunk)onChunk(audio);}
    else{
     // TTS failure: the approved text is still shown as captions (it was
     // authorized), so a safety referral is never lost; no audio plays.
     try{audio=await speak({text,validatedTeaching:out.validatedTeaching,onFirstBytes:()=>stages.mark('ttsFirstBytes'),onChunk});}
     catch(e){out.ttsError=/^[a-z_]{1,40}$/.test(String(e?.code))?String(e.code):'tts_failed';audio=null;}
     if(key&&audio){scriptAudio.set(key,audio);out.cache='miss';}
    }
    if(audio)stages.mark('ttsComplete');
    out.played={text,captions,turnId,audio};
   },
   stop(){},
  };
 }
 async function speakDecision(authorizer,decision,stages,turnId,stream,{textOnly=false}={}){
  const out={textOnly,quiet:quietSpeech&&(decision.decision==='identity-notice'||decision.decision==='safety-continue'),fixed:decision.speech?.source==='fixed',validatedTeaching:decision.speech?.source==='validated',played:null,cache:null,ttsError:null};
  const channel=createSpeechChannel({authorizer,sink:sinkFor(stages,out,stream),maxTurnLatencyMs,clock,log});
  if(turnId>0)channel.beginTurn(turnId);
  const r=await channel.deliver(decision);
  return {...out,delivered:r.played,dropReason:r.played?null:r.reason};
 }
 const withMeta=(stream,extra)=>stream&&{begin:m=>stream.begin({...m,...extra}),chunk:b=>stream.chunk(b)};
 function result({decision,authorizer,stages,spoken,heard}){
  stages.mark('responseReady');
  const marks=stages.snapshot();
  return {
   turnId:decision.turnId,decision:decision.decision,
   captions:spoken.played?.captions??null,
   audio:spoken.played?.audio??null,
   speechSource:decision.speech?.source??null,scriptId:decision.speech?.scriptId??null,
   sources:decision.sources.map(s=>s.id),
   verseReferences:decision.verseReferences||[],
   // Model/deterministic step names and outcomes only (no text).
   trace:decision.trace.map(t=>({step:t.step,kind:t.kind,result:t.result})),
   heard,
   timing:{clock:'server-monotonic-ms-since-endpoint',marks,durations:stageDurations(marks),scriptCache:spoken.cache,dropped:spoken.dropReason,ttsError:spoken.ttsError},
   state:authorizer.snapshot(),
  };
 }

 return Object.freeze({
  blockers:Object.freeze(blockers),ready:blockers.length===0,acceptanceMode:probe.acceptanceMode,
  // Open Ask with a brief social greeting when enabled.
  async open({sessionId,stream=null,textOnly=false}){
   if(blockers.length)throw Object.assign(new Error('blocked'),{code:'blocked',blockers});
   const stages=createStageClock(clock);
   const authorizer=instrumented(stages).restoreSession(sessionId,null,{assessment});
   const decision=openingGreeting&&surface?.kind==='ask'&&!assessment.active?await authorizer.openingGreeting():authorizer.openingNotice();
   stages.mark('authorized');
   const spoken=await speakDecision(authorizer,decision,stages,0,withMeta(stream,{decision:decision.decision,heard:null}),{textOnly});
   return result({decision,authorizer,stages,spoken,heard:null});
  },
  // One final learner turn. `state` comes from the verified session token.
  // `text` (typed turn, already bounded by the route) replaces transcription;
  // both inputs use the same authorizer. Ask typed turns stop before synthesis.
  async turn({sessionId,state,turnId,audio,type,text=null,stream=null}){
   if(blockers.length)throw Object.assign(new Error('blocked'),{code:'blocked',blockers});
   const stages=createStageClock(clock);
   // A failure here happens before any decision: the route may release the
   // session's progression claim (voiceRouteHandler.mjs).
   let transcript;
   if(typeof text==='string')transcript=text;
   else try{transcript=await transcribe({audio,type});}catch(e){throw Object.assign(e instanceof Error?e:new Error('transcribe_failed'),{beforeDecision:true});}
   stages.mark('transcriptFinal');
   const safety=instrumented(stages);
   const authorizer=safety.restoreSession(sessionId,state,{assessment});
   authorizer.beginTurn(turnId);
   const decision=await authorizer.authorizeTurn({turnId,transcript,final:true});
   stages.mark('authorized');
   // A disclosure is never echoed back or kept (#70 7382680483).
   const heard=decision.decision==='safety'||decision.decision==='safety-continue'?null:transcript;
   const spoken=await speakDecision(authorizer,decision,stages,turnId,withMeta(stream,{decision:decision.decision,heard,verseReferences:decision.verseReferences||[]}),{textOnly:surface?.kind==='ask'&&typeof text==='string'});
   return result({decision,authorizer,stages,spoken,heard});
  },
 });
}
