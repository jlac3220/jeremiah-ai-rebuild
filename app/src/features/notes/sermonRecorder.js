// Records a sermon and turns it into notes (owner, Dec 22 2026: "record and
// then summary in notes in a folder in the app"). One recorder for the whole
// app, so you can look up a verse in the Bible while it keeps recording.
//
// It only listens. The recording is cut into 2-minute files; each is saved on
// this device the moment it is cut, then sent to be written out as text.
import {setVoiceBusy,HANDOVER_EVENT} from '../live/liveVoiceStore.js';
import * as store from './notesStore.js';

const ENDPOINT='/api/jeremiah/live-voice?action=';
export const PIECE_MS=120_000;
const GAP_MS=10_000; // no heartbeat for this long: the phone had put the page to sleep
const TYPES=['audio/mp4;codecs=mp4a.40.2','audio/mp4','audio/webm;codecs=opus','audio/webm'];

let state={recording:false,starting:false,id:null,ms:0,level:0,error:'',warning:'',awake:null,working:null,version:0};
const listeners=new Set();
const set=patch=>{state={...state,...patch};listeners.forEach(f=>f());};
const changed=()=>set({version:state.version+1}); // a saved note changed
export const getRecorder=()=>state;
export const subscribeRecorder=f=>{listeners.add(f);return()=>{listeners.delete(f);};};

let stream=null,recorder=null,note=null,index=0,pieceMs=0,beat=null,lastBeat=0,lock=null,audio=null,muted=false,saves=[];

const micProblem=e=>e?.name==='NotAllowedError'?'The microphone is blocked. Allow it for this site in your browser settings, then try again.'
 :e?.name==='NotFoundError'?'No microphone was found on this device.':'The microphone couldn’t start. Close other apps using it and try again.';
// The preacher is across the room, so the phone-call filters stay off.
const openMic=()=>navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:true}});

async function stayAwake(){
 try{lock=await navigator.wakeLock.request('screen');if(!state.recording){release();return;}set({awake:true});lock.addEventListener('release',()=>{lock=null;if(state.recording)set({awake:false});});}
 catch{set({awake:false});}
}
function release(){lock?.release?.().catch(()=>{});lock=null;}

function cut(){
 // The next file starts before the last one stops, so no words fall between.
 const last=recorder;
 const type=TYPES.find(t=>MediaRecorder.isTypeSupported(t));
 const r=new MediaRecorder(stream,{...(type?{mimeType:type}:{}),audioBitsPerSecond:48_000});
 const parts=[];const mine={noteId:note.id,index:index++};
 r.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};
 r.stopped=new Promise(done=>{r.onstop=()=>{
  const ms=r.ms||0;
  const work=(async()=>{
   const blob=new Blob(parts,{type:r.mimeType||type||'audio/mp4'});
   if(blob.size)await store.putPiece({...mine,ms,type:blob.type.split(';')[0],data:await blob.arrayBuffer(),text:null});
   if(note?.id===mine.noteId&&state.recording){note={...note,ms:state.ms};await store.putNote(note);}
  })().catch(()=>set({warning:'This phone couldn’t save part of the recording. Free up some storage.'}));
  saves.push(work);work.then(()=>{if(state.recording)void writeOut(mine.noteId).catch(()=>{});});done(work);
 };});
 r.start();recorder=r;
 if(last){last.ms=pieceMs;try{last.stop();}catch{/* already stopped */}}
 pieceMs=0;
}
function watchTrack(){
 const [t]=stream.getAudioTracks();muted=false;
 t.onmute=()=>{muted=true;lost();};
 t.onunmute=()=>{muted=false;};
 t.onended=()=>{muted=true;lost();void reopen();};
}
function lost(){
 if(!state.recording)return;
 const at=Math.floor(state.ms/1000);
 if(note.gaps?.at(-1)!==at)note={...note,gaps:[...(note.gaps||[]),at]};
 set({warning:'Part of the sermon was missed: the screen locked or another app took the microphone. Keep this screen on.'});
}
let reopening=false;
async function reopen(){
 if(!state.recording||reopening||document.visibilityState!=='visible')return;
 reopening=true;
 try{const s=await openMic();if(!state.recording){s.getTracks().forEach(t=>t.stop());return;}
  stream.getTracks().forEach(t=>{t.onended=null;t.stop();});stream=s;watchTrack();listenLevel();cut();}
 catch{set({warning:'The microphone stopped. Tap Finish to keep what was recorded.'});}
 finally{reopening=false;}
}
function listenLevel(){
 try{audio?.close();const C=window.AudioContext||window.webkitAudioContext;audio=new C();void audio.resume?.();
  const a=audio.createAnalyser();a.fftSize=8192;audio.createMediaStreamSource(stream).connect(a);const buf=new Float32Array(a.fftSize);
  audio.read=()=>{a.getFloatTimeDomainData(buf);let p=0;for(const x of buf)p+=x*x;return Math.min(1,Math.sqrt(p/buf.length)*9);};
 }catch{audio=null;}
}
function tick(){
 const now=Date.now(),d=now-lastBeat;lastBeat=now;
 if(d>GAP_MS){lost();if(stream.getAudioTracks()[0]?.readyState!=='live')void reopen();return;}
 if(muted){set({level:0});return;}
 pieceMs+=d;set({ms:state.ms+d,level:audio?.read?.()??0});
 if(pieceMs>=PIECE_MS)try{cut();}catch{void reopen();}
}
function onVisible(){
 if(!state.recording)return;
 if(document.visibilityState==='visible'){void stayAwake();if(stream.getAudioTracks()[0]?.readyState!=='live')void reopen();}
 else if(pieceMs>3000)try{cut();}catch{/* the next beat recovers */} // save now, in case the phone closes the page
}

export async function startSermon(){
 if(state.recording||state.starting)return;
 set({starting:true,error:'',warning:''});
 window.dispatchEvent(new Event(HANDOVER_EVENT)); // a Live talk lets go of the microphone
 try{
  if(typeof MediaRecorder==='undefined'||!navigator.mediaDevices?.getUserMedia)throw Object.assign(new Error(),{plain:'This browser can’t record. Use Safari or Chrome.'});
  stream=await openMic();
  note={id:Date.now().toString(36)+Math.random().toString(36).slice(2,7),folder:'Sermons',title:'New sermon',createdAt:Date.now(),ms:0,state:'recording',gaps:[]};
  index=0;pieceMs=0;recorder=null;saves=[];
  await store.putNote(note);
  watchTrack();listenLevel();cut();
 }catch(e){
  stream?.getTracks().forEach(t=>t.stop());stream=null;
  set({starting:false,error:e?.plain||micProblem(e)});return;
 }
 lastBeat=Date.now();beat=setInterval(tick,200);
 set({starting:false,recording:true,id:note.id,ms:0,level:0,version:state.version+1});
 setVoiceBusy(()=>{window.location.hash='notes';});
 document.addEventListener('visibilitychange',onVisible);
 void stayAwake();void navigator.storage?.persist?.().catch(()=>{});
}
export async function finishSermon(){
 if(!state.recording)return null;
 const id=note.id,ms=state.ms,r=recorder;
 clearInterval(beat);setVoiceBusy(null);document.removeEventListener('visibilitychange',onVisible);
 set({recording:false,level:0});
 r.ms=pieceMs;
 if(r.state!=='inactive')r.stop();
 await r.stopped;await Promise.all(saves);
 stream.getTracks().forEach(t=>{t.onended=t.onmute=null;t.stop();});stream=null;recorder=null;audio?.close?.();audio=null;release();
 await store.putNote({...note,ms,state:'saved'});note=null;changed();
 void makeNotes(id);
 return id;
}

// ---------------- recording -> words -> notes ----------------
async function post(action,body,type){
 let r;
 try{r=await fetch(ENDPOINT+action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':type},body});}
 catch{throw Object.assign(new Error('offline'),{reason:'offline'});}
 let j={};try{j=await r.json();}catch{/* not JSON */}
 if(!r.ok||!j.ok)throw Object.assign(new Error('failed'),{reason:j.reason||String(r.status)});
 return j;
}
// One writer at a time per note; callers share it.
const writing=new Map();
function writeOut(id){
 if(!writing.has(id))writing.set(id,(async()=>{
  for(;;){
   const next=(await store.getPieces(id)).find(p=>p.text===null);
   if(!next)return;
   const j=await post('sermon-transcribe',new Blob([next.data],{type:next.type}),next.type);
   await store.putPiece({...next,text:j.text||''});
  }
 })().finally(()=>writing.delete(id)));
 return writing.get(id);
}
export async function makeNotes(id){
 if(state.working||state.recording&&state.id===id)return;
 set({working:id});
 const save=async patch=>{const n=await store.getNote(id);if(n)await store.putNote({...n,...patch});changed();};
 try{
  await writing.get(id)?.catch(()=>{});
  await writeOut(id);
  const pieces=await store.getPieces(id);
  const n=await store.getNote(id);
  const text=pieces.length?pieces.map(p=>p.text).filter(Boolean).join(' '):n?.text||'';
  await save({text});
  if(text.trim().length<80)throw Object.assign(new Error(),{reason:'too-short'});
  const {notes}=await post('sermon-notes',JSON.stringify({transcript:text}),'application/json');
  const now=await store.getNote(id);
  await save({...notes,title:now?.renamed?now.title:notes.title,preacher:now?.preacherTyped?now.preacher:notes.preacher||now?.preacher||'',state:'done',reason:''});
 }catch(e){await save({state:'saved',reason:e?.reason||'storage'}).catch(()=>{});}
 finally{set({working:null});}
}
// A recording cut off by a crash or a closed page: keep what was saved.
export async function recoverNotes(){
 for(const n of await store.listNotes())if(n.state==='recording'&&n.id!==state.id)await store.putNote({...n,state:'saved',reason:'',cutShort:true});
}
export const noteChanged=changed;
