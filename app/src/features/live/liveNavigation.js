import {parseStandardReference} from '../../core/practice/standardsPractice.js';
import {BIBLE_BOOKS,normalizeBibleBookName} from '../../core/bible/bibleCatalog.js';
import {setBibleReaderIntent} from '../../core/bible/bibleReaderIntent.js';
// Moving around the app by voice (owner, Dec 13 2026): "if I'm practicing and
// I say 'start lesson one' it opens... 'I have a question about the Shema'
// goes to Ask Jeremiah". Jeremiah's brain calls go_to (server/liveTalkHandler
// GO_TO_TOOL) with one place from a fixed list; this file, on the device,
// checks it and says where it leads. Nothing here submits or records anything.
// Owner, Dec 13 2026: the flame in the bottom menu makes the whole app
// hands-free ("self driving voice"), so the app's own places are listed too.
export const GO_TO_TARGETS=Object.freeze(['practice_home','review','keep_learning','learn_new','todays_verse','lesson_verses','my_verses','passage','ask_jeremiah','home','lessons','my_lesson','read_bible','progress','profile']);
export const AUTOSTART_KEY='jeremiah.live.autostart.v1';
export const PENDING_KEY='jeremiah.live.go.v1';

// One Practice (owner, Dec 22 2026: "the old practice is still active"). These
// opened the older Live practice screen, which keeps its own list of verses.
// They now open the Practice page, whose microphone needs the call to end.
export const PRACTICE_GO_EVENT='jeremiah:practice-go';
const PRACTICE=Object.freeze({hash:'practice',endsCall:true});
const PLACES=Object.freeze({
 practice_home:{...PRACTICE,say:'Opening Practice.'},
 review:{...PRACTICE,say:'Opening your review.'},
 keep_learning:{...PRACTICE,say:'Opening the verse you were learning.'},
 learn_new:{...PRACTICE,say:'Opening Learn a new verse.'},
 todays_verse:{...PRACTICE,say:'Opening today’s verse.'},
 lesson_verses:{...PRACTICE,say:'Opening your lesson verses.'},
 my_verses:{...PRACTICE,say:'Opening My verses.'},
 passage:{...PRACTICE,say:''},
 ask_jeremiah:{route:'talk',say:'Opening Ask Jeremiah.'},
 // The rest of the app (no Live call of its own). my_lesson opens a lesson,
 // which has its own narrator, so the call ends there.
 home:{hash:'home',say:'Opening Home.'},
 lessons:{hash:'classroom',say:'Opening your lessons.'},
 my_lesson:{hash:'lesson',say:'Opening your lesson.',endsCall:true},
 read_bible:{hash:'bibleSupport',say:''},
 progress:{hash:'progress',say:'Opening your progress.'},
 profile:{hash:'profile',say:'Opening your profile.'},
});
const SPOKEN_ORDINALS=t=>t.replace(/^(first|1st)\s/i,'1 ').replace(/^(second|2nd)\s/i,'2 ').replace(/^(third|3rd)\s/i,'3 ');

// "acts chapter two", "First John 3", "John 3:16" -> {book, chapter, verse, reference} for reading, or null.
const WORD_NUMBERS=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen','twenty'];
export function parseReadingReference(raw){
 let t=SPOKEN_ORDINALS(String(raw||'').replace(/\s+/g,' ').trim()).replace(/\b(chapter|verse|verses)\b/gi,' ');
 t=t.replace(/\b[a-z]+\b/gi,w=>{const n=WORD_NUMBERS.indexOf(w.toLowerCase());return n>0?String(n):w;}).replace(/\s+/g,' ').trim();
 const m=t.match(/^(\d?\s?[A-Za-z][A-Za-z ]*?)\s+(\d+)(?:\s*[:. ]\s*(\d+))?\s*$/);
 if(!m)return null;
 const name=normalizeBibleBookName(m[1]);
 const book=BIBLE_BOOKS.find(b=>[b.name,b.osis,...(b.aliases||[])].some(n=>normalizeBibleBookName(n)===name));
 const chapter=Number(m[2]),verse=m[3]?Number(m[3]):null;
 if(!book||!chapter||chapter>book.chapters)return null;
 return {book:book.name,chapter,verse,reference:book.name+' '+chapter+(verse?':'+verse:'')};
}

// "acts 2 38", "Acts 2:38", "John 3:16 through 17" -> a passage, or null.
export function parseSpokenReference(raw){
 const t=SPOKEN_ORDINALS(String(raw||'').replace(/\s+/g,' ').trim())
  .replace(/\b(chapter|verse|verses)\b/gi,' ').replace(/\s+(through|thru|to)\s+/gi,'-')
  .replace(/^(\D+?)\s*(\d+)\s*[:. ]\s*(\d+)/,'$1 $2:$3').replace(/\s+/g,' ').trim();
 return parseStandardReference(t);
}

// The brain's arguments, as JSON text. Returns {target, question, reference, route, say} or null.
export function parseGoTo(argumentsJson){
 let a;try{a=typeof argumentsJson==='string'?JSON.parse(argumentsJson):argumentsJson;}catch{return null;}
 const target=a?.target;
 if(!GO_TO_TARGETS.includes(target))return null;
 const question=target==='ask_jeremiah'?String(a?.question||'').replace(/\s+/g,' ').trim().slice(0,200):'';
 if(target==='passage'){
  const p=parseSpokenReference(String(a?.reference||'').slice(0,60));
  if(!p)return null;
  return {target,question:'',reference:p.reference,passage:p,...PRACTICE,say:`Opening ${p.reference}.`};
 }
 if(target==='read_bible'){
  const r=parseReadingReference(String(a?.reference||'').slice(0,60));
  if(!r)return null;
  return {target,question:'',reference:r.reference,reading:r,...PLACES.read_bible,say:`Opening ${r.reference}.`};
 }
 return {target,question,...PLACES[target]};
}

// Opens one of the app's own places (those with a hash): sets what the page
// reads on arrival (the Bible's chapter, the lesson to resume), then moves.
export async function openAppPlace(go){
 if(!go?.hash)return false;
 if(go.target==='read_bible'&&go.reading){
  setBibleReaderIntent({book:go.reading.book,chapter:go.reading.chapter,verse:go.reading.verse,endVerse:go.reading.verse},{returnRoute:'home',source:'jeremiah-voice'});
  window.dispatchEvent(new Event('jeremiah:bible-intent')); // already on the Bible page
 }
 if(go.target==='my_lesson'){
  const [{getLearningDashboard},{setClassroomEntryIntent,CLASSROOM_ENTRY_INTENTS},{setActiveClassroomStandardId,setActiveClassroomSessionPreset}]=await Promise.all([
   import('../../core/classroom/learningDashboard.js'),import('../../core/classroom/classroomEntryIntent.js'),import('../../core/classroom/classroomSessionData.js')]);
  const active=getLearningDashboard().active;
  if(!active){window.location.hash='classroom';return true;}
  setClassroomEntryIntent(active.started?CLASSROOM_ENTRY_INTENTS.RESUME:CLASSROOM_ENTRY_INTENTS.DIRECT);
  setActiveClassroomStandardId(active.content.standardId);
  setActiveClassroomSessionPreset(active.preset);
 }
 if(go.hash==='practice')savePendingGo(window.sessionStorage,go); // read by the Practice page
 window.location.hash=go.hash;
 window.scrollTo(0,0);
 if(go.hash==='practice')window.dispatchEvent(new Event(PRACTICE_GO_EVENT)); // already there
 return true;
}

// The flame in the bottom menu hands a call over to a Live page: that page
// starts its own call on arrival (only within a few seconds of the move).
export function markAutostart(storage,now=Date.now()){try{storage?.setItem(AUTOSTART_KEY,String(now));}catch{/* optional */}}
export function takeAutostart(storage,now=Date.now()){
 try{const at=Number(storage?.getItem(AUTOSTART_KEY));storage?.removeItem(AUTOSTART_KEY);return at>0&&now-at<15000;}catch{return false;}
}

// A move to the other Live page survives the page change in session storage.
export function savePendingGo(storage,go){try{storage?.setItem(PENDING_KEY,JSON.stringify({target:go.target,question:go.question||'',reference:go.reference||'',at:Date.now()}));}catch{/* optional */}}
export function takePendingGo(storage,now=Date.now()){
 try{
  const raw=storage?.getItem(PENDING_KEY);storage?.removeItem(PENDING_KEY);
  const g=raw&&JSON.parse(raw);
  if(!g||now-g.at>60000)return null; // only a move made in the last minute
  return parseGoTo(g);
 }catch{return null;}
}

// The tool result Jeremiah reads before confirming.
export const goToResult=(go,extra={})=>go
 ?{opened:go.target,then:`Say only: "${go.say}"`,...extra}
 :{error:'unknown-place',then:'Say you can’t open that from here yet.'};
