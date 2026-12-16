// Jeremiah Live: owner trial screen state (issue #91, assignment #81 7381987874).
// Pure and presentation-level. It turns transport events into what the screen
// shows: phase, mute, captions, timing. It holds NO doctrine, grading,
// recall scoring, progress or navigation, and it never claims audio that a
// transport did not report. The only transport in this slice is the
// deterministic mock (mockLiveTransport.js); `mock:true` is carried in state
// so the screen can never present simulated events as a real connection.

export const LIVE_PHASES=Object.freeze(['idle','connecting','listening','user-speaking','overlap','thinking','jeremiah-speaking','standby','error','ended']);
const ACTIVE=new Set(['listening','user-speaking','overlap','thinking','jeremiah-speaking','standby']);
export const isActivePhase=phase=>ACTIVE.has(phase);

export function initialLiveSession({mock=true}={}){
 return {phase:'idle',mock,muted:false,captions:[],reason:null,startedAt:null,endedAt:null,interruptions:0};
}

const capCaptions=list=>list.slice(-8);
function closeSpeaking(captions,suffix){
 const last=captions.at(-1);
 if(!last||last.who!=='jeremiah'||last.done)return captions;
 return [...captions.slice(0,-1),{...last,done:true,interrupted:Boolean(suffix)}];
}

export function reduceLiveSession(state,event){
 if(!event||typeof event.type!=='string')return state;
 if(state.phase==='ended'&&event.type!=='reset')return state;
 switch(event.type){
  case 'start':return state.phase==='idle'?{...state,phase:'connecting',reason:null}:state;
  case 'connected':return state.phase==='connecting'?{...state,phase:'listening',startedAt:event.at??null}:state;
  case 'jeremiah-speech-start':
   if(!isActivePhase(state.phase))return state;
   return {...state,phase:'jeremiah-speaking',captions:capCaptions([...state.captions,{who:'jeremiah',text:'',done:false,source:event.source||null}])};
  case 'jeremiah-speech-delta':{
   const last=state.captions.at(-1);
   if(state.phase!=='jeremiah-speaking'||!last||last.who!=='jeremiah'||last.done)return state;
   return {...state,captions:[...state.captions.slice(0,-1),{...last,text:(last.text+event.text).slice(0,600)}]};
  }
  case 'jeremiah-speech-end':
   if(state.phase!=='jeremiah-speaking')return state;
   return {...state,phase:'listening',captions:closeSpeaking(state.captions,false)};
  case 'user-speech-start':
   // A muted microphone hears nothing: no speech can start.
   if(state.muted||!isActivePhase(state.phase))return state;
   if(state.phase==='jeremiah-speaking')return {...state,phase:'overlap',interruptions:state.interruptions+1,captions:closeSpeaking(state.captions,true)};
   return {...state,phase:'user-speaking'};
  case 'yielded':return state.phase==='overlap'?{...state,phase:'user-speaking'}:state;
  case 'user-speech-end':{
   if(!['user-speaking','overlap'].includes(state.phase))return state;
   const captions=event.text?capCaptions([...state.captions,{who:'you',text:String(event.text).slice(0,300),done:true}]):state.captions;
   return {...state,phase:'thinking',captions};
  }
  case 'thinking':return isActivePhase(state.phase)?{...state,phase:'thinking'}:state;
  case 'standby':return ['listening'].includes(state.phase)?{...state,phase:'standby'}:state;
  case 'resume':return state.phase==='standby'?{...state,phase:'listening'}:state;
  case 'mute':return isActivePhase(state.phase)||state.phase==='connecting'?{...state,muted:true,phase:state.phase==='user-speaking'?'thinking':state.phase}:state;
  case 'unmute':return {...state,muted:false};
  case 'error':return state.phase==='idle'?state:{...state,phase:'error',reason:event.reason||'connection-lost',captions:closeSpeaking(state.captions,true)};
  case 'ended':return {...state,phase:'ended',reason:state.phase==='error'?state.reason:(event.reason||'user-ended'),endedAt:event.at??null,muted:false,captions:closeSpeaking(state.captions,true)};
  case 'reset':return initialLiveSession({mock:typeof event.mock==='boolean'?event.mock:state.mock});
  default:return state;
 }
}

// VoicePresence mood for each phase. Only the moods the shared component
// already has (shared/voice/presenceMood.js); 'listening' only while the
// session is open and the microphone is not muted.
export function livePresenceMood(state){
 const {phase,muted}=state;
 if(phase==='idle')return 'tap';
 if(phase==='connecting')return 'preparing';
 if(phase==='jeremiah-speaking')return 'speaking';
 if(phase==='thinking')return 'thinking';
 if(phase==='error')return 'error';
 if(phase==='standby'||phase==='ended')return 'paused';
 return muted?'paused':'listening';
}

const REASONS={
 'user-ended':'You ended the conversation.',
 'cancelled-before-connect':'Cancelled before connecting. Nothing was started.',
 'connection-lost':'The connection dropped, so the conversation ended. Nothing is still listening.',
 'trial-expired':'The trial time limit was reached.',
 'start-failed':'The real conversation could not start. Nothing is listening.',
};
export function liveStatusText(state){
 const p=state.phase;
 if(p==='idle')return 'Ready when you are.';
 if(p==='connecting')return state.muted?'Connecting… (microphone muted)':'Connecting…';
 if(p==='ended')return REASONS[state.reason]||'Conversation ended.';
 if(p==='error')return REASONS[state.reason]||'Something went wrong. The conversation stopped.';
 if(state.muted&&p!=='jeremiah-speaking'&&p!=='thinking')return 'Microphone muted. Jeremiah can’t hear you.';
 return {
  'listening':'Listening. Take your time.',
  'user-speaking':'You’re speaking…',
  'overlap':'You spoke over Jeremiah, so he stopped to listen.',
  'thinking':'Jeremiah is thinking…',
  'jeremiah-speaking':state.muted?'Jeremiah is speaking (your microphone is muted).':'Jeremiah is speaking. You can interrupt any time.',
  'standby':'Standby. Quiet until you speak again.',
 }[p];
}
