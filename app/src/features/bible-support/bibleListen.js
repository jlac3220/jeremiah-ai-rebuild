// The Bible, read aloud (owner, Dec 23 2026: "Can he read the Bible to me and
// check it as I listen?"). Recordings are made free from this app's own KJV text
// by scripts/make-bible-audio.py, with the second each verse starts. A chapter
// without one simply has no Listen button.
import {HANDOVER_EVENT,VOICE_START_EVENT} from '../live/liveVoiceStore.js';

const BASE='/bible-audio/',KEY='jeremiah.bible.listen.v1';
let index=null;
export async function loadListenIndex(fetcher=fetch){
 if(!index)index=fetcher(BASE+'index.json').then(r=>{if(!r.ok)throw new Error('none');return r.json();}).catch(()=>{index=null;return {};});
 return index;
}
export const hasAudio=(all,book,chapter)=>Array.isArray(all?.[book]?.[chapter]);
export const audioCount=(all,book)=>Object.values(all?.[book]||{}).filter(Array.isArray).length;
// Added to a chapter button's spoken name, so the mark is heard as well as seen.
export const aloudLabel=(all,book,chapter)=>hasAudio(all,book,chapter)?', Jeremiah can read it to you':'';
// Verse being read at this second. The last number is the end of the chapter.
export function verseAt(times,t){let v=1;while(v<times.length-1&&times[v]<=t+.05)v++;return v;}
// Checked off only when it was really heard: skipping to the end does not count.
export const heardEnough=(heard,total)=>total>0&&heard.length>=Math.ceil(total*.9);

const read=()=>{try{return JSON.parse(localStorage.getItem(KEY))||{};}catch{return {};}};
const write=x=>{try{localStorage.setItem(KEY,JSON.stringify(x));}catch{/* this visit only */}};
export const listenPlace=(book,chapter)=>{const p=read().place;return p?.book===book&&p.chapter===chapter?p:null;};
export const keepGoing=()=>read().keepGoing===true;
export const setKeepGoing=on=>write({...read(),keepGoing:on});
const savePlace=place=>write({...read(),place});

let audio=null,now=null,state={book:null,chapter:null,playing:false,loading:false,verse:null,error:''};
const listeners=new Set();
const set=patch=>{state={...state,...patch};listeners.forEach(f=>f());};
export const getListen=()=>state;
export const subscribeListen=f=>{listeners.add(f);return()=>{listeners.delete(f);};};

function player(){
 if(audio)return audio;
 audio=new Audio();audio.preload='auto';
 audio.addEventListener('timeupdate',()=>{
  if(!now||audio.paused)return;
  const verse=verseAt(now.times,audio.currentTime);
  if(verse===state.verse)return;
  // A verse counts once it has been read through to the next one.
  if(state.verse&&verse===state.verse+1&&!now.heard.includes(state.verse))now.heard.push(state.verse);
  savePlace({book:now.book,chapter:now.chapter,verse,heard:now.heard});set({verse});
 });
 audio.addEventListener('playing',()=>set({playing:true,loading:false,error:''}));
 audio.addEventListener('waiting',()=>set({loading:true}));
 audio.addEventListener('pause',()=>set({playing:false,loading:false}));
 audio.addEventListener('error',()=>{if(now)set({playing:false,loading:false,error:'That didn’t load. Check your connection and try again.'});});
 audio.addEventListener('ended',()=>{
  const done=now;if(!done)return;
  const total=done.times.length-1;if(!done.heard.includes(total))done.heard.push(total);
  savePlace(null);set({playing:false,verse:null});
  done.onDone(heardEnough(done.heard,total));
 });
 const quiet=()=>audio.pause(); // a call or a sermon recording needs the room quiet
 window.addEventListener(VOICE_START_EVENT,quiet);window.addEventListener(HANDOVER_EVENT,quiet);
 return audio;
}
// Called from a tap, or when one chapter leads into the next.
export function listen({book,chapter,times,from=null,onDone}){
 const a=player(),same=now?.book===book&&now.chapter===chapter;
 const place=listenPlace(book,chapter),verse=from||(same&&state.verse)||place?.verse||1;
 if(!same){
  now={book,chapter,times,heard:from===1?[]:[...(place?.heard||[])],onDone};
  a.src=`${BASE}${book.replace(/ /g,'')}/${chapter}.m4a?v=${times.at(-1)}`; // a new recording is never mixed with a saved old one
 }else{now.onDone=onDone;if(from===1)now.heard=[];}
 if(from===1)savePlace(null);
 set({book,chapter,verse,loading:true,error:''});
 const seek=()=>{if(!same||from||a.ended)a.currentTime=Math.max(0,times[verse-1]-.1);};
 if(a.readyState>0)seek();else if(verse>1)a.addEventListener('loadedmetadata',seek,{once:true});
 a.play().catch(e=>{if(e?.name!=='AbortError')set({playing:false,loading:false,error:e?.name==='NotAllowedError'?'Tap Listen to keep going.':state.error});});
 try{
  navigator.mediaSession.metadata=new MediaMetadata({title:`${book} ${chapter}`,artist:'King James Bible',album:'Jeremiah'});
  navigator.mediaSession.setActionHandler('play',()=>void a.play());navigator.mediaSession.setActionHandler('pause',()=>a.pause());
 }catch{/* optional */}
}
// While he reads, touching a verse takes him there (owner, Dec 24 2026). When he is
// not reading, false: the touch opens that verse as it always has.
export function jumpTo(book,chapter,verse){
 if(now?.book!==book||now.chapter!==chapter||!(state.playing||state.loading))return false;
 listen({book,chapter,times:now.times,from:verse,onDone:now.onDone});return true;
}
// "Listen from here" on a verse's own page: the Listen button picks this up.
let queued=null;
export const queueListen=place=>{queued=place;};
export function takeQueued(book,chapter){const q=queued;if(q?.book!==book||q.chapter!==chapter)return null;queued=null;return q.verse;}
export const pauseListen=()=>audio?.pause();
export function stopListen(){if(!audio)return;now=null;audio.pause();audio.removeAttribute('src');audio.load();set({book:null,chapter:null,playing:false,loading:false,verse:null,error:''});}
