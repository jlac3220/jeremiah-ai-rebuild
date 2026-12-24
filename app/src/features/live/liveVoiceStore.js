// The flame in the bottom menu (owner, Dec 13 2026: "a self driving voice…
// it helps the app become hands free"). One small shared store: the call
// itself lives in LiveVoiceController (mounted once in App.jsx, so it keeps
// going as you move between screens); the flame button in BottomNav reads
// this store and taps through it. The owner's on/off switch is in Profile.
import {LIVE_MOCK_PREVIEW_BUILD} from './liveRoute.js';
import {isMicBlocked} from './micHelp.js';

// Two modes (owner, Dec 24 2026). Basic: recorded narration, read lessons, typed answers.
// Jeremiah Live: "app comes alive ... it will be an option to turn on". Basic until they
// turn Live on; everything that opens a call asks this first.
export const VOICE_FLAME_KEY='jeremiah.mode.v1';
const local=()=>{try{return window.localStorage;}catch{return null;}};

// True in Live mode. Preview builds only, like every Live route.
export function voiceFlameOn(storage=local(),build=LIVE_MOCK_PREVIEW_BUILD){
 if(build!==true)return false;
 try{return storage?.getItem(VOICE_FLAME_KEY)==='live';}catch{return false;}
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
// The chapter open in the Bible reader ("John 3"), or null.
let chapter=null;
export const FLAME_MOVED_EVENT='jeremiah:flame-moved';
export const setFlameChapter=reference=>{chapter=reference||null;if(typeof window!=='undefined')window.dispatchEvent(new Event(FLAME_MOVED_EVENT));};
// What the Bible page offers to read next: {reference:'Acts 2:38',label:'Acts 2',
// resume:true} for a saved place, or null.
let nextUp=null;
export const setFlameNext=x=>{nextUp=x||null;};
const PAGE_OF={'':'home',home:'home',askJeremiah:'chat',classroom:'lessons',study:'lessons',bibleSupport:'bible',progress:'progress',profile:'profile',notes:'profile'};
export function flamePlace(hash=typeof window==='undefined'?'':window.location.hash){
 const page=PAGE_OF[String(hash).replace(/^#\/?/,'')]||null;
 const open=page==='bible'?chapter:null;
 return {page,chapter:open,next:page==='bible'&&!open?nextUp:null};
}
// His first words on a page. They are given to him word for word: when his
// backend chose them, his voice filled the wait with "Yeah." (owner's real
// calls, Dec 22 2026). '' = no page known, so he chooses his own.
// Each area gets its own (owner, Dec 22 2026: "he was supposed to say something
// about that area").
const HELLO=Object.freeze({home:'Hi! What’s on your mind?',chat:'Hi! What would you like to talk about?',lessons:'Hi! Want to start your lesson, or do you have a question?',
 bible:'Hi! Want to open a chapter, or do you have a question?',progress:'Hi! Want to go to your lesson, or do you have a question?',profile:'Hi! Can I help you find something?'});
export const flameOpening=({page,chapter:c,next:n}={},v=null,talked=false)=>v?`Want to practice ${v}, or do you have a question about it?`
 :page==='bible'&&c?`Hi! Do you have a question about ${c}?`
 :page==='bible'&&n?`Hi! Want to ${n.resume?'pick up in':'read'} ${n.label}, or do you have a question?`
 :page==='chat'&&talked?'Let’s keep going. What’s on your mind?'
 :HELLO[page]||'';
// Anything playing (Listen, a clip) stops when he starts to talk.
export const VOICE_START_EVENT='jeremiah:voice-start';

export const getVoice=()=>shown;
export function setVoice(patch){state={...state,...patch};publish();}
export function subscribeVoice(f){subscribers.add(f);return ()=>{subscribers.delete(f);};}

// The controller registers how a tap works; until it does, no flame shows.
export function registerVoiceTap(fn){tapHandler=fn||null;setVoice({ready:Boolean(fn),enabled:Boolean(fn)&&voiceFlameOn()});}
// While a sermon is being recorded the microphone is taken: the flame leads
// back to the recording instead of starting a talk.
let busy=null;
export const setVoiceBusy=fn=>{busy=fn||null;};
export const voiceBusy=()=>Boolean(busy);
export function tapVoice(){if(busy)busy();else if(borrowed)borrowed.onTap();else tapHandler?.();}

// Something typed during a call, for him to know about.
let teller=()=>{};
export const registerTell=fn=>{teller=fn||(()=>{});};
export const tellJeremiah=text=>teller(text);
// The words of the last call as he holds them (tests and older pages).
export function registerTranscript(fn){transcriptSource=fn||(()=>'');}
export const voiceTranscript=()=>transcriptSource()||'';

export function setVoiceFlame(on,storage=local()){
 try{if(on)storage?.setItem(VOICE_FLAME_KEY,'live');else storage?.removeItem(VOICE_FLAME_KEY);}catch{/* optional */}
 setVoice({enabled:Boolean(tapHandler)&&voiceFlameOn(storage)});
 if(!on)window.dispatchEvent(new Event('jeremiah:voice-off'));
}
// Something in Basic needs Live: offer it (ModeSheet.jsx). then: {label, run}, what they
// were after, for the tap that follows turning it on. In Live it simply runs.
export const OFFER_LIVE_EVENT='jeremiah:offer-live';
export function needLive(then){
 if(voiceFlameOn()){then?.run();return;}
 window.dispatchEvent(new CustomEvent(OFFER_LIVE_EVENT,{detail:then||null}));
}
// The microphone help is said once, not on every page they open afterwards.
if(typeof window!=='undefined')window.addEventListener?.('hashchange',()=>{if(!state.live&&isMicBlocked(state.status))setVoice({phase:'idle',status:''});});
