// Streaming transcription turns for hands-free "Talk with Jeremiah"
// (assignment #81 7418310357). DORMANT: no page imports this module
// (test-stt-compare.mjs checks that). It is the browser half of the
// dormant streaming path in prototypes/jeremiah-live/voice/ (see
// STREAMING_STT_PLAN.md) and was exercised only offline, against simulated provider events.
//
// What it changes compared with the current turn-based path
// (LiveConversation.jsx + handsFree.js):
//  - The SAME turn detector decides when a turn starts, when Jeremiah is
//    interrupted (barge-in) and when it ends. Thresholds, noise handling and
//    the barge-in rule are therefore identical. False turns from music or
//    background speech are NOT reduced by streaming. Only the wait after the
//    end of speech changes.
//  - Audio goes to a transcription-only provider session while the learner
//    is still speaking, instead of being recorded and uploaded after the end.
//    Audio is sent ONLY while a turn is open (pending or speaking). Between
//    turns, and while the microphone is muted, nothing is sent, so nothing is
//    billed for silence or for Jeremiah's own voice.
//  - At the end of a turn the buffer is COMMITTED; a cancelled or discarded
//    turn is CLEARED. Only the provider's COMPLETED transcript for a committed
//    item becomes a learner turn. Partials are for display only and can never
//    reach onTurn.
//  - An empty final transcript (music, a cough) is dropped here, so it never
//    becomes a server turn.
//
// Unchanged: the server still receives TEXT and runs the full turn
// authorizer, moderation, ledger and the approved-before-playback speech
// channel. Nothing here can make Jeremiah speak.
//
// Provider event and command names follow the provider's published realtime
// transcription interface as recorded in the dormant adapter. They are
// UNVERIFIED from the build sandbox and must be confirmed before wiring.
import {createTurnDetector} from './handsFree.js';

export const STREAMING_TURN_DEFAULTS=Object.freeze({
 finalTimeoutMs:3000,   // no completed transcript this long after commit: give up on that turn
 maxTranscriptChars:2000,
});

// eslint-disable-next-line no-control-regex -- strips control characters from provider text
const CONTROL=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const clean=(s,max)=>typeof s==='string'?s.replace(CONTROL,' ').replace(/\s+/g,' ').trim().slice(0,max):'';

// send(cmd): delivers one command to the provider session (the page encodes
//   cmd.audio as base64 PCM; the simulator counts it).
// onTurn({transcript,speechEnd,committedAt,localId}): ONE completed learner
//   turn, in commit order. The page posts transcript to the server.
// onBargeIn(): the learner started talking over Jeremiah; stop his audio.
// onEvent(e): status only (start, discard, empty, error, partial).
export function createStreamingTurnController({
 detector=createTurnDetector(),send,onTurn,onBargeIn=()=>{},onEvent=()=>{},
 setTimer=(fn,ms)=>setTimeout(fn,ms),clearTimer=x=>clearTimeout(x),
 options={},
}={}){
 if(typeof send!=='function'||typeof onTurn!=='function')throw new Error('send and onTurn required');
 const c={...STREAMING_TURN_DEFAULTS,...options};
 let open=false,seq=0;
 const pending=[];            // committed turns awaiting their final transcript, in commit order
 const stats={appendedMs:0,appends:0,commits:0,clears:0,finals:0,empties:0,failures:0,timeouts:0,partials:0};
 const safe=(fn,x)=>{try{fn(x);}catch{/* the page's handler must not break the loop */}};

 function append(audio,ms){send({type:'input_audio_buffer.append',audio});stats.appends++;stats.appendedMs+=ms;}
 function clear(){send({type:'input_audio_buffer.clear'});stats.clears++;}
 // Deliver completed turns strictly in commit order.
 function flush(){
  while(pending.length&&pending[0].done){
   const p=pending.shift();
   if(p.timer)clearTimer(p.timer);
   if(p.result.ok)safe(onTurn,{transcript:p.result.transcript,speechEnd:p.speechEnd,committedAt:p.committedAt,localId:p.localId});
  }
 }
 function settle(p,result){if(p.done)return;p.done=true;p.result=result;if(p.timer){clearTimer(p.timer);p.timer=null;}flush();}

 return Object.freeze({
  // One microphone frame. level: RMS 0..1; t: monotonic ms; audio: that
  // frame's PCM (opaque here); ms: frame length.
  frame(level,t,{jeremiahSpeaking=false,audio=null,ms=20}={}){
   const e=detector.frame(level,t,{jeremiahSpeaking});
   if(!e){if(open)append(audio,ms);return null;}
   if(e.type==='pending'){open=true;append(audio,ms);return e;}
   if(e.type==='cancel'){if(open){open=false;clear();}return e;}
   if(e.type==='start'){
    if(open)append(audio,ms);
    if(e.bargeIn)safe(onBargeIn);
    safe(onEvent,{type:'start',bargeIn:e.bargeIn,t});
    return e;
   }
   if(e.type==='discard'){if(open){open=false;clear();}safe(onEvent,{type:'discard',reason:e.reason,t});return e;}
   if(e.type==='end'){
    if(!open)return e;
    open=false;
    send({type:'input_audio_buffer.commit'});stats.commits++;
    const p={localId:++seq,itemId:null,speechEnd:e.lastVoiceAt,committedAt:t,done:false,result:null,timer:null};
    p.timer=setTimer(()=>{p.timer=null;if(!p.done){stats.timeouts++;safe(onEvent,{type:'error',reason:'stt-final-timeout',localId:p.localId});settle(p,{ok:false});}},c.finalTimeoutMs);
    pending.push(p);
    return e;
   }
   return e;
  },
  // One provider event. Anything unrecognised is ignored, including any model
  // audio or response event, which a transcription session must never send.
  handle(ev){
   if(!ev||typeof ev.type!=='string')return;
   if(ev.type==='input_audio_buffer.committed'&&typeof ev.item_id==='string'){
    const p=pending.find(x=>x.itemId===null&&!x.done);if(p)p.itemId=ev.item_id;return;
   }
   const p=typeof ev.item_id==='string'?pending.find(x=>x.itemId===ev.item_id):null;
   if(ev.type==='conversation.item.input_audio_transcription.delta'){
    if(p&&typeof ev.delta==='string'){stats.partials++;safe(onEvent,{type:'partial',localId:p.localId});}
    return;
   }
   if(ev.type==='conversation.item.input_audio_transcription.completed'){
    if(!p||p.done)return;
    const text=clean(ev.transcript,c.maxTranscriptChars);
    if(!text){stats.empties++;safe(onEvent,{type:'empty',localId:p.localId});settle(p,{ok:false});return;}
    stats.finals++;settle(p,{ok:true,transcript:text});return;
   }
   if(ev.type==='conversation.item.input_audio_transcription.failed'){
    if(!p||p.done)return;
    stats.failures++;safe(onEvent,{type:'error',reason:'stt-final-failed',localId:p.localId});settle(p,{ok:false});return;
   }
   if(ev.type==='error'){
    // A session-level error fails every turn still waiting; the page falls
    // back to the turn-based path (or typing) for the rest of the conversation.
    for(const x of pending)if(!x.done){stats.failures++;x.done=true;x.result={ok:false};}
    flush();safe(onEvent,{type:'error',reason:'stt-session-error'});
   }
  },
  // Mute, typed turn or end: close any open turn without committing it.
  reset(){if(open){open=false;clear();}detector.reset();},
  get open(){return open;},
  get waiting(){return pending.filter(p=>!p.done).length;},
  stats:()=>({...stats}),
 });
}
