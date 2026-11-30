// Drives a recall session with injected voice adapters, so the whole
// listen/speak loop runs offline in tests with mocks.
//   speak(line, {signal}) -> Promise<'ended'|'failed'>   (Ash clip playback)
//   listen({signal})      -> Promise<{transcript, confidence}|{noSpeech:true}|{error}>
// A listen error (mic denied, unsupported) switches the session to typing:
// the learner can always type, and nothing is ever recorded or uploaded by us.
import {createSession,reduceSession} from './recallSession.js';

export function createPracticeController({items,speak,listen,onChange=()=>{},onOutcome=()=>{},welcome=true}){
 let state=createSession(items,{welcome});
 let inputMode='voice'; // 'voice' | 'typing'
 let abort=null,running=false,generation=0;
 const shown=[]; // lines shown on screen (text fallback / captions)

 const publish=()=>onChange({state,inputMode,captions:shown.slice(-4)});

 function dispatch(event){
  const before=state;
  state=reduceSession(state,event);
  for(const [id,outcome] of Object.entries(state.outcomes))if(before.outcomes[id]!==outcome)onOutcome(id,outcome);
  publish();
 }

 function cancelIo(){abort?.abort();abort=null;}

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
     if(inputMode==='typing')return; // wait for submitTyped()
     abort=new AbortController();
     const heard=await listen({signal:abort.signal});
     if(generation!==myGeneration)return;
     if(heard?.error){inputMode='typing';publish();return;}
     if(heard?.noSpeech||!String(heard?.transcript||'').trim())dispatch({type:'NO_SPEECH'});
     else dispatch({type:'HEARD',transcript:heard.transcript,confidence:heard.confidence,source:'voice'});
    }else return;
   }
  }finally{if(generation===myGeneration)running=false;}
 }

 function interrupt(){generation++;running=false;cancelIo();}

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
  useTyping(){if(inputMode==='typing')return;interrupt();inputMode='typing';if(state.phase==='paused')dispatch({type:'RESUME'});else publish();void run();},
  useVoice(){if(inputMode==='voice')return;inputMode='voice';publish();if(state.turn.kind==='listen'){interrupt();void run();}},
  submitTyped(text){
   if(state.turn.kind!=='listen')return false;
   interrupt();
   if(!String(text||'').trim())dispatch({type:'NO_SPEECH'});
   else dispatch({type:'HEARD',transcript:text,source:'typed'});
   void run();
   return true;
  },
 };
}
