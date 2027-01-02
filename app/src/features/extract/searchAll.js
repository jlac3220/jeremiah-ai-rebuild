// "Search all, for each site, with an estimated price" (owner, Jan 2 2027). Works through
// a whole list one at a time. Every step is saved, so closing the app only pauses it.
import {getNote,listNotes,putNote} from '../notes/notesStore.js';
import {fromList,runItem,sameLink} from './extractJob.js';
import {lastThatFits} from './pdfPages.js';
// Dollars, from OpenAI's price list (Jan 2027). Listening is per minute of sound. Writing
// the points is per go: a usual cost, and a high one for a long, full sermon.
export const PRICE=Object.freeze({minute:0.0045,write:0.1,writeMost:0.2,dayCap:5,monthCap:20,googleHours:8,guessSeconds:3600});
const isTube=e=>e.audio?.startsWith('youtube:');
const goesIn=n=>{if(n.kind!=='pdf')return 1;let from=Math.max(0,...n.done.map(d=>d.to))+1,k=0;while(from<=n.pages.length){from=lastThatFits(n.pages,from)+1;k++;}return k;};
// For list entries ({title,audio,link,seconds}) or things already saved (notes).
export function estimate(things){
 let low=0,most=0,tube=0,guessed=0;
 for(const t of things){
  const note=Boolean(t.folder),sound=note?t.kind==='audio':true,secs=note?(t.ms||0)/1000:t.seconds,goes=note?goesIn(t):1;
  const s=sound?secs||PRICE.guessSeconds:0;if(sound&&!secs)guessed++;
  if(isTube(t))tube+=s;else{low+=s/60*PRICE.minute;most+=s/60*PRICE.minute;}
  low+=goes*PRICE.write;most+=goes*PRICE.writeMost;
 }
 return {low,most,guessed,tubeHours:tube/3600,days:Math.max(1,Math.ceil(most/PRICE.dayCap),Math.ceil(tube/3600/PRICE.googleHours)),overMonth:most>PRICE.monthCap};
}
export const money=x=>x<0.95?`${Math.max(1,Math.round(x*10))*10} cents`:x<10?`$${x.toFixed(2).replace(/\.?0+$/,m=>m.startsWith('.')?'':m)}`:`$${Math.round(x)}`;
export const unfinished=list=>list.filter(n=>!n.ideas&&n.reason!=='pdf-scan'&&(n.kind!=='pdf'||n.pages.length));

// These stop the whole run, because the next one would fail the same way.
const STOP=new Set(['no-credit','budget','budget-check','google-limit','offline','owner-only','401','missing_api_key','missing_brain_model','gemini-key','youtube-key','youtube','storage']);
const ID='search-all';
export const getAll=async()=>(await getNote(ID))||null;
export const clearAll=async()=>{const q=await getAll();if(q)await putNote({...q,left:[],state:'done',cleared:true});tell();};
const ears=new Set();
export const onAll=f=>{ears.add(f);return()=>ears.delete(f);};
const tell=()=>{for(const f of ears)f();};
let going=null,halt=false;
export const allGoing=()=>Boolean(going);
export const pauseAll=()=>{halt=true;tell();};
// Everything left in one saved thing: for a long PDF, every run of pages.
export async function finish(id,run=runItem,again=false){
 if(again){const n=await getNote(id);if(!n)return;if(n.kind!=='pdf'){await run(id);return;}if(n.again!==again)await putNote({...n,again,ideas:null,done:[],todo:null});}
 for(let i=0;i<60;i++){
  const n=await getNote(id);if(!n)return;
  if(n.kind!=='pdf'){if(!n.ideas)await run(id);return;}
  if(!n.pages.length)return;
  if(!n.todo){const from=Math.max(0,...n.done.map(d=>d.to))+1;if(from>n.pages.length)return;await putNote({...n,todo:{from,to:lastThatFits(n.pages,from)},reason:''});}
  await run(id);
 }
}
async function awake(){try{return await navigator.wakeLock?.request('screen');}catch{return null;}}
export async function startAll({title,show=null,entries,again=false}){
 // Only what is needed to open each one again later.
 const left=entries.map(e=>e.folder?{id:e.id,title:e.title,...(again&&{again:Date.now()})}:{title:e.title,audio:e.audio||'',link:e.link||'',seconds:e.seconds||0,date:e.date||0});
 await putNote({id:ID,folder:'Scan',title,show:show&&{title:show.title,link:show.link,church:Boolean(show.church)},left,total:left.length,skipped:[],state:'going',why:'',createdAt:Date.now()});
 return goAll();
}
export function goAll({get=fromList,run=runItem}={}){
 if(going)return going;
 halt=false;
 going=(async()=>{
  let lock=await awake(),misses=0;
  const again=()=>{if(document.visibilityState==='visible')void awake().then(l=>{lock=l||lock;});};
  if(typeof document!=='undefined')document.addEventListener('visibilitychange',again);
  const save=async patch=>{const q=await getAll();await putNote({...q,...patch});tell();};
  try{
   await save({state:'going',why:''});
   for(;;){
    const q=await getAll();if(!q?.left.length){await save({state:'done'});return;}
    if(halt){await save({state:'paused',why:''});return;}
    const e=q.left[0];let why='';
    try{
     let id=e.id;
     if(!id){const had=(await listNotes()).find(n=>n.folder==='Links'&&(e.audio?n.audio===e.audio:sameLink(n.link,e.link)));id=had?had.id:(await get(e,q.show)).id;}
     await finish(id,run,e.again);misses=0;
    }catch(x){why=x?.reason||'storage';}
    // Too many requests for now: wait and go on with the same one.
    if(why==='gate_limit'){await save({why});for(let i=0;i<300&&!halt;i++)await new Promise(r=>setTimeout(r,1000));await save({why:''});continue;}
    if(STOP.has(why)||why&&++misses>=4){await save({state:'paused',why});return;}
    const now=await getAll();
    await save({left:now.left.slice(1),skipped:why?[...now.skipped,{title:e.title,why}]:now.skipped});
   }
  }finally{if(typeof document!=='undefined')document.removeEventListener('visibilitychange',again);void lock?.release?.().catch(()=>{});going=null;tell();}
 })();
 tell();
 return going;
}
// The phone cuts the line when the app goes to the back. Coming back picks it up again.
if(typeof document!=='undefined')document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&!going)void getAll().then(q=>{if(q?.state==='paused'&&q.why==='offline'&&q.left.length)void goAll();}).catch(()=>{});});
