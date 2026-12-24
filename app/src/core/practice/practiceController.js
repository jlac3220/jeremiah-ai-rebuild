// Drives a recall session with injected voice adapters, so the whole
// listen/speak loop runs offline in tests with mocks.
//   speak(line, {signal}) -> Promise<'ended'|'failed'>   (Ash clip playback)
//   listen({signal})      -> Promise<{transcript, confidence}|{noSpeech:true}|{error}>
// A listen error never fails silently: it is published as voiceError for the
// on-screen voice check. 'not-allowed' and 'not-capturing' (the recognizer
// started but no audio arrived, seen on iPhone after the first answer) first
// switch to tap-to-answer, because some browsers (iOS Safari) only start the
// microphone reliably from a tap; any other error, or a second failure in tap
// mode, switches to typing. Hands-free stays the default until then. The learner can always type,
// and nothing is ever recorded or uploaded by us.
const TAP_MAY_HELP=new Set(['not-allowed','not-capturing']);
import {createSession,reduceSession} from './recallSession.js';

const wordsIn=text=>String(text||'').trim().split(/\s+/).filter(Boolean).length;
const pause=(ms,signal)=>new Promise(resolve=>{
 if(!ms||signal?.aborted){resolve();return;}
 const t=setTimeout(resolve,ms);
 signal?.addEventListener('abort',()=>{clearTimeout(t);resolve();},{once:true});
});

// listenGapMs: a short pause after Jeremiah's clip ends and before the
// microphone opens on its own, so the phone can finish switching from playing
// to listening. Not used for a tapped "Answer", which must start in the tap.
export function createPracticeController({items,speak,listen,onChange=()=>{},onOutcome=()=>{},onHeard=()=>{},welcome=true,blind=false,listenGapMs=0}){
 let state=createSession(items,{welcome,blind});
 let inputMode='voice'; // 'voice' | 'tap' (listen starts from a tap) | 'typing'
 let voiceError=null;
 let abort=null,running=false,generation=0;
 const shown=[]; // lines shown on screen (text fallback / captions)

 const publish=()=>onChange({state,inputMode,voiceError,captions:shown.slice(-4)});

 const heardOn=new Set(); // a second try comes after a hint
 function dispatch(event){
  const before=state;
  if(event.type==='HEARD'&&state.items?.[state.index]){onHeard(state.items[state.index],{...event,helped:heardOn.has(state.index)});heardOn.add(state.index);}
  state=reduceSession(state,event);
  for(const [id,outcome] of Object.entries(state.outcomes))if(before.outcomes[id]!==outcome)onOutcome(id,outcome);
  publish();
 }

 function cancelIo(){abort?.abort();abort=null;}
 const expectedWords=()=>wordsIn(state.items?.[state.index]?.kjvText);

 async function run(){
  if(running)return;
  running=true;
  const myGeneration=generation;
  try{
   while(generation===myGeneration){
    const turn=state.turn;
    if(turn.kind==='speak'){
     for(const line of turn.lines){
      shown.push(line);publish();
      if(state.muted||generation!==myGeneration)continue;
      abort=new AbortController();
      await speak(line,{signal:abort.signal}); // a failed clip still shows its text
      if(generation!==myGeneration)return;
     }
     if(generation!==myGeneration)return;
     dispatch({type:'SPOKEN'});
    }else if(turn.kind==='listen'){
     if(inputMode!=='voice')return; // wait for listenNow() or submitTyped()
     abort=new AbortController();
     const signal=abort.signal;
     if(listenGapMs){await pause(listenGapMs,signal);if(generation!==myGeneration)return;}
     const heard=await listen({signal,expectedWords:expectedWords()});
     if(generation!==myGeneration)return;
     if(!applyHeard(heard))return;
    }else return;
   }
  }finally{if(generation===myGeneration)running=false;}
 }

 // Returns false when the session must wait for the learner (tap or typing).
 function applyHeard(heard){
  if(heard?.error){
   voiceError=heard.error;
   inputMode=inputMode==='voice'&&TAP_MAY_HELP.has(heard.error)?'tap':'typing';
   publish();return false;
  }
  voiceError=null;
  if(heard?.noSpeech||!String(heard?.transcript||'').trim())dispatch({type:'NO_SPEECH'});
  else dispatch({type:'HEARD',transcript:heard.transcript,confidence:heard.confidence,source:'voice'});
  return true;
 }

 function interrupt(){generation++;running=false;cancelIo();}

 // Starts listening synchronously (no await before listen()), so a click
 // handler that calls it starts recognition inside the tap.
 function listenInTap(){
  interrupt();
  const myGeneration=generation;running=true;
  abort=new AbortController();
  listen({signal:abort.signal,expectedWords:expectedWords()}).then(heard=>{
   if(generation!==myGeneration)return;
   running=false;
   if(applyHeard(heard))void run();
  });
 }

 return {
  get state(){return state;},
  get inputMode(){return inputMode;},
  start(){interrupt();dispatch({type:'START'});void run();},
  pause(){interrupt();dispatch({type:'PAUSE'});},
  resume(){interrupt();dispatch({type:'RESUME'});void run();},
  stop(){interrupt();dispatch({type:'STOP'});},
  skip(){interrupt();dispatch({type:'SKIP'});void run();},
  mute(){dispatch({type:'MUTE'});cancelIo();},
  unmute(){dispatch({type:'UNMUTE'});},
  // Switching to typing never submits, grades or advances. During Jeremiah's
  // line the line keeps playing and the session simply waits for typed text
  // at the next listen turn; during a listen turn the open recording or
  // recognition is cancelled and its late result is discarded (generation).
  // Typing stays on for later turns until the learner chooses voice.
  useTyping(){
   if(inputMode==='typing')return;
   inputMode='typing';
   if(state.phase==='paused'){interrupt();dispatch({type:'RESUME'});void run();return;} // choosing to type is choosing to go on
   if(state.turn.kind==='listen'){interrupt();voiceError=null;}
   publish();
  },
  // 'Read before you try': cancels any clip or capture (late results are
  // discarded) and shows the verse. Nothing is graded or advanced.
  study(){if(state.blind||!['speaking','listening','paused'].includes(state.phase))return false;interrupt();dispatch({type:'STUDY'});return true;},
  // Hides the verse; Jeremiah gives the same reference again, then listens
  // (or waits for typed text).
  recall(){if(state.phase!=='studying')return false;interrupt();dispatch({type:'RECALL'});void run();return true;},
  // Call directly from a click: listen() (and so recognition.start()) runs
  // synchronously inside the tap, which browsers like iOS Safari require.
  listenNow(){
   if(state.turn.kind!=='listen'||inputMode==='typing')return false;
   listenInTap();
   return true;
  },
  // "Try voice again": also called from a click, so the first listen starts inside the tap.
  // During Jeremiah's line the running loop listens when the line ends.
  useVoice(){if(inputMode==='voice')return;inputMode='voice';voiceError=null;publish();if(state.turn.kind==='listen'&&state.phase==='listening')listenInTap();},
  submitTyped(text){
   if(state.turn.kind!=='listen'||state.phase!=='listening')return false;
   interrupt();
   if(!String(text||'').trim())dispatch({type:'NO_SPEECH'});
   else dispatch({type:'HEARD',transcript:text,source:'typed'});
   void run();
   return true;
  },
 };
}
