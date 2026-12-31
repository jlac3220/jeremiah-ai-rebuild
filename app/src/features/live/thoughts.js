// Record what you think while you look around the app (owner, Dec 31 2026: "some sort of
// 'record' option for people who get the link to explore the app"). It only listens. The
// recording is cut when they move to another screen, so their words are kept with the
// screen they were looking at. Each cut is written out as text and the sound is let go.
import {HANDOVER_EVENT,VOICE_START_EVENT,flamePlace,setVoiceBusy,tapVoice} from './liveVoiceStore.js';

export const LIMITS=Object.freeze({pieceMs:110_000,shortMs:1200,totalMs:600_000});
const KEY='jeremiah.thoughts.v1',TYPES=['audio/mp4;codecs=mp4a.40.2','audio/mp4','audio/webm;codecs=opus','audio/webm'];
const SCREENS={'':'Home',home:'Home',askJeremiah:'Chat',classroom:'Lessons',study:'Lessons',lesson:'Lesson',bibleSupport:'Bible',progress:'Progress',profile:'Profile',notes:'Notes',practice:'Practice','lesson-aloud':'Lesson out loud'};
export function screenName(hash,chapter=''){const k=String(hash||'').replace(/^#\/?/,'').split('?')[0];return k==='bibleSupport'&&chapter?`Bible, ${chapter}`:SCREENS[k]||'Home';}
// Neighboring words from the same screen are one note.
export function addWords(notes,page,text){
 const t=String(text||'').replace(/\s+/g,' ').trim();if(!t)return notes;
 const last=notes.at(-1);
 return last?.page===page?[...notes.slice(0,-1),{page,text:(last.text+' '+t).trim()}]:[...notes,{page,text:t}];
}
const box=()=>{try{return window.localStorage;}catch{return null;}};
function load(){try{const d=JSON.parse(box()?.getItem(KEY)||'null');return Array.isArray(d?.notes)?{notes:d.notes.filter(n=>n?.page&&typeof n.text==='string'),ms:Number(d.ms)||0}:{notes:[],ms:0};}catch{return {notes:[],ms:0};}}

let state={phase:'idle',ms:0,writing:0,problem:'',open:false,...(typeof window==='undefined'?{notes:[]}:(({notes,ms})=>({notes,saidMs:ms}))(load()))};
state.saidMs||=0;
const listeners=new Set();
const set=p=>{state={...state,...p};if('notes' in p||'saidMs' in p)try{if(state.notes.length)box()?.setItem(KEY,JSON.stringify({notes:state.notes,ms:state.saidMs}));else box()?.removeItem(KEY);}catch{/* this visit only */}listeners.forEach(f=>f());};
export const getThoughts=()=>state;
export const subscribeThoughts=f=>{listeners.add(f);return()=>{listeners.delete(f);};};
// How many top bars have a place for the button. With none (some lessons), the page holds it.
export const placeButton=()=>{set({placed:(state.placed||0)+1});return()=>set({placed:state.placed-1});};
export const openThoughts=open=>set({open,problem:''});
export const editNote=(i,text)=>set({notes:state.notes.map((n,j)=>j===i?{...n,text}:n)});

let stream=null,recorder=null,pieceMs=0,beat=null,last=0,queue=[],busy=null;
const here=()=>screenName(window.location.hash,flamePlace().chapter);
const WHY={'owner-only':'Your sign-in ran out. Sign in again on your Profile, then tap Write it out.',budget:'Recording is resting for today. You can type what you wanted to say.'};
async function write(piece){
 const r=await fetch('/api/jeremiah/live-voice?action=sermon-transcribe&for=thoughts',{method:'POST',credentials:'same-origin',headers:{'Content-Type':piece.blob.type.split(';')[0]},body:piece.blob});
 const j=await r.json().catch(()=>({}));if(!r.ok||!j.ok)throw Object.assign(new Error(j.reason||'failed'),{reason:j.reason});
 return j.text;
}
// In order, so the notes read the way they were said. What fails stays here to try again.
export function writeOut(){
 return busy||=(async()=>{
  let problem='';
  while(queue.length){
   set({writing:queue.length});
   try{const p=queue[0],text=await write(p);queue.shift();set({notes:addWords(state.notes,p.page,text)});}
   catch(e){problem=WHY[e.reason]||'I couldn’t write out the last part yet. Keep this page open and try again, or type it.';break;}
  }
  busy=null;set({writing:queue.length,problem});
 })();
}
function cut(more){
 const r=recorder,ms=pieceMs;recorder=null;pieceMs=0;
 if(more){
  const type=TYPES.find(t=>MediaRecorder.isTypeSupported(t)),n=new MediaRecorder(stream,{...(type?{mimeType:type}:{}),audioBitsPerSecond:32_000}),parts=[];
  n.page=here();n.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};
  n.done=new Promise(ok=>{n.onstop=()=>{if(n.ms>=400&&parts.length)queue.push({page:n.page,blob:new Blob(parts,{type:n.mimeType||type||'audio/mp4'})});ok();};});
  n.start();recorder=n;
 }
 if(!r)return Promise.resolve();
 r.ms=ms;try{r.stop();}catch{/* already stopped */}
 return r.done.then(()=>{void writeOut();});
}
// Passing through a screen quickly isn't a cut: those words belong where they land.
function moved(){if(!recorder)return;const page=here();if(page===recorder.page)return;if(pieceMs<LIMITS.shortMs)recorder.page=page;else void cut(true);}
function tick(){
 const now=Date.now(),d=Math.min(1000,now-last);last=now;pieceMs+=d;set({ms:state.ms+d});moved();
 if(state.ms>=LIMITS.totalMs)void stopThoughts();else if(pieceMs>=LIMITS.pieceMs)void cut(true);
}
const quiet=()=>{void stopThoughts(false);};
export async function startThoughts(){
 if(state.phase!=='idle')return;
 set({phase:'starting',problem:''});
 window.dispatchEvent(new Event(HANDOVER_EVENT)); // a call lets go of the microphone
 try{
  if(typeof MediaRecorder==='undefined'||!navigator.mediaDevices?.getUserMedia)throw Object.assign(new Error(),{plain:'This browser can’t record. You can type what you think instead.'});
  stream=await navigator.mediaDevices.getUserMedia({audio:true});
  await cut(true);
 }catch(e){
  stream?.getTracks().forEach(t=>t.stop());stream=null;recorder=null;
  set({phase:'idle',problem:e?.plain||(e?.name==='NotAllowedError'?'The microphone is blocked. Allow it for this site in your browser settings, or type what you think.':'The microphone didn’t start. Try again, or type what you think.')});return;
 }
 stream.getAudioTracks()[0].onended=()=>{void stopThoughts();}; // another app, or Practice, took it
 last=Date.now();beat=setInterval(tick,250);
 // The flame still works: it keeps what was said and starts his call.
 setVoiceBusy(()=>{void stopThoughts(false).then(tapVoice);});
 window.addEventListener(VOICE_START_EVENT,quiet);window.addEventListener(HANDOVER_EVENT,quiet);
 set({phase:'recording',ms:0,open:false});
}
export async function stopThoughts(open=true){
 if(state.phase!=='recording')return;
 clearInterval(beat);setVoiceBusy(null);window.removeEventListener(VOICE_START_EVENT,quiet);window.removeEventListener(HANDOVER_EVENT,quiet);
 set({phase:'idle',open,saidMs:state.saidMs+state.ms});
 const s=stream;s?.getAudioTracks().forEach(t=>{t.onended=null;});
 await cut(false);s?.getTracks().forEach(t=>t.stop());if(stream===s)stream=null;
}
export function throwAway(){queue=[];set({notes:[],saidMs:0,writing:0,problem:'',open:false});}
export const waitingToWrite=()=>queue.length;
export async function sendThoughts(extra=''){
 const lines=addWords(state.notes,here(),extra).map(n=>({who:'you',page:n.page,text:n.text})).filter(l=>l.text.trim());
 const r=await fetch('/api/jeremiah/live-voice?action=talk-feedback',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'thoughts',lines,minutes:Math.max(1,Math.round(state.saidMs/60000))})}).catch(()=>null);
 if(!r?.ok)throw new Error(r?.status===403?'Your sign-in ran out. Sign in again on your Profile, then send it.':'That didn’t send. It’s still here, so try again in a minute.');
 queue=[];set({notes:[],saidMs:0,writing:0,problem:''});
}
