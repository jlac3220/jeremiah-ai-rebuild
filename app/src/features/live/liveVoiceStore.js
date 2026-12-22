// The flame in the bottom menu (owner, Dec 13 2026: "a self driving voice…
// it helps the app become hands free"). One small shared store: the call
// itself lives in LiveVoiceController (mounted once in App.jsx, so it keeps
// going as you move between screens); the flame button in BottomNav reads
// this store and taps through it. The owner's on/off switch is in Profile.
import {LIVE_MOCK_PREVIEW_BUILD} from './liveRoute.js';

export const VOICE_FLAME_KEY='jeremiah.live.voiceFlame.v1';
const local=()=>{try{return window.localStorage;}catch{return null;}};

// On unless switched off. Preview builds only, like every Live route.
export function voiceFlameOn(storage=local(),build=LIVE_MOCK_PREVIEW_BUILD){
 if(build!==true)return false;
 try{return storage?.getItem(VOICE_FLAME_KEY)!=='off';}catch{return true;}
}

let state={ready:false,enabled:false,phase:'idle',live:false,status:'',hasTranscript:false};
let tapHandler=null;
let transcriptSource=()=>'';
const subscribers=new Set();

// Hands-free practice borrows the flame while it is open (owner, Dec 22 2026):
// the flame then shows and drives that call, and the app-wide call lets go.
let borrowed=null;let shown=state;
const publish=()=>{shown=borrowed?{...state,...borrowed.view}:state;subscribers.forEach(f=>f());};
export const HANDOVER_EVENT='jeremiah:voice-handover';
export function borrowFlame(onTap){
 const me={onTap,view:{ready:true,enabled:true,phase:'idle',live:false,status:'',hasTranscript:false}};
 borrowed=me;publish();
 if(typeof window!=='undefined')window.dispatchEvent(new Event(HANDOVER_EVENT));
 return {set:patch=>{me.view={...me.view,...patch};if(borrowed===me)publish();},release:()=>{if(borrowed===me){borrowed=null;publish();}}};
}

// The verse on the Practice page, for the flame's next call. null elsewhere.
let verse=null;
export const setFlameVerse=reference=>{verse=reference||null;};
export const flameVerse=()=>verse;

export const getVoice=()=>shown;
export function setVoice(patch){state={...state,...patch};publish();}
export function subscribeVoice(f){subscribers.add(f);return ()=>{subscribers.delete(f);};}

// The controller registers how a tap works; until it does, no flame shows.
export function registerVoiceTap(fn){tapHandler=fn||null;setVoice({ready:Boolean(fn),enabled:Boolean(fn)&&voiceFlameOn()});}
export function tapVoice(){if(borrowed)borrowed.onTap();else tapHandler?.();}

// The words of the last conversation, for "Copy transcript" by the flame.
export function registerTranscript(fn){transcriptSource=fn||(()=>'');}
export const voiceTranscript=()=>transcriptSource()||'';
export async function copyVoiceTranscript(){
 const t=voiceTranscript();
 if(!t)return false;
 try{await navigator.clipboard.writeText(t);return true;}
 catch{
  const a=document.createElement('textarea');a.value=t;a.setAttribute('readonly','');a.style.position='fixed';a.style.opacity='0';
  document.body.append(a);a.select();let done=false;try{done=document.execCommand('copy');}catch{/* unsupported */}a.remove();return done;
 }
}

export function setVoiceFlame(on,storage=local()){
 try{if(on)storage?.removeItem(VOICE_FLAME_KEY);else storage?.setItem(VOICE_FLAME_KEY,'off');}catch{/* optional */}
 setVoice({enabled:Boolean(tapHandler)&&voiceFlameOn(storage)});
 if(!on)window.dispatchEvent(new Event('jeremiah:voice-off'));
}
