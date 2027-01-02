// Every finished scan, its full words included, goes to his private library on the server
// and comes back on any device. Nothing is ever listened to twice.
import {deleteNote,getNote,listNotes,putNote} from '../notes/notesStore.js';
import {ask} from './extractJob.js';
const send=(op,x={})=>ask('library',{op,...x});
const b64=b=>{const u=new Uint8Array(b);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s);};
const un64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
export async function pack(note){
 const {kept:_k,reason:_r,...rest}=note,text=new TextEncoder().encode(JSON.stringify(rest));
 if(typeof CompressionStream==='undefined')return 'j'+b64(text);
 return 'z'+b64(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
}
export async function unpack(data){
 const u=un64(data.slice(1)),raw=data[0]==='z'?await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():u;
 return JSON.parse(new TextDecoder().decode(raw));
}
// A mark of what was sent, so a changed scan goes up again.
const markOf=n=>[n.ideas?.points.length,n.stamp||'',n.shelf||'',n.done?.length||0].join('|');
let busy=null;
export function syncLibrary({call=send,onEach}={}){
 busy=busy||(async()=>{
  const {ids,gone}=await call('list'),there=new Set(ids),off=new Set(gone);
  for(const n of (await listNotes()).filter(x=>x.folder==='Links')){
   if(off.has(n.id)&&n.kept){await deleteNote(n.id);onEach?.();continue;} // deleted on another device
   if(!n.ideas||n.kept===markOf(n)&&there.has(n.id))continue;
   try{await call('put',{id:n.id,data:await pack(n)});const now=await getNote(n.id);if(now)await putNote({...now,kept:markOf(n)});}
   catch(e){if(!/^library/.test(e?.reason||''))throw e;}
  }
  for(const id of ids)if(!off.has(id)&&!(await getNote(id))){const {data}=await call('get',{id});if(!data)continue;const n=await unpack(data);await putNote({...n,reason:'',kept:markOf(n)});onEach?.();}
 })().finally(()=>{busy=null;});
 return busy;
}
export const forget=async id=>{await deleteNote(id);await send('remove',{id}).catch(()=>{});};

// ---- finding a subject in everything he has saved: free, on his own device ----
const COMMON=new Set('the and that this with from have has had were was are for not but they them their there then than what when which who whom will would shall should could can may must into unto upon about also all any been being his her him its our your you she how why where does did done one two more most other some such only own same very just like said says say saying because through over under after before again every each both god lord jesus christ bible student teach teaches teaching'.split(' '));
const stem=w=>w.replace(/(ations?|ings?|edly|ed|es|s|ly)$/,'').slice(0,12);
export const wordsOf=t=>(t.toLowerCase().match(/[a-z]{3,}/g)||[]).filter(w=>!COMMON.has(w)).map(stem).filter(w=>w.length>2);
const refs=t=>(t.toLowerCase().match(/\b(?:[123] ?)?[a-z]+\.? \d+:\d+/g)||[]).map(r=>r.replace(/\./g,''));
export const pieces=(text,size=1100)=>{const out=[];let now='';for(const s of text.split(/(?<=[.!?])\s+|\n+/)){if(now&&now.length+s.length>size){out.push(now);now='';}now+=(now?' ':'')+s;while(now.length>size*1.5){out.push(now.slice(0,size));now=now.slice(size);}}if(now.trim())out.push(now);return out;};
const allWords=n=>n.kind==='pdf'?n.pages:n.texts.filter(t=>typeof t==='string');
export async function findPassages(list,subject,{most=36,each=4}={}){
 const want=[...new Set(wordsOf(subject))],verses=refs(subject);if(!want.length&&!verses.length)return [];
 const rows=[],seen=new Map();let total=0;
 for(const n of list.filter(x=>x.folder==='Links'&&allWords(x).length)){
  for(const text of allWords(n).flatMap(t=>pieces(t))){
   total++;const have=new Set(wordsOf(text)),hit=want.filter(w=>have.has(w)),low=text.toLowerCase().replace(/\./g,''),v=verses.filter(r=>low.includes(r)).length;
   for(const w of hit)seen.set(w,(seen.get(w)||0)+1);
   if(hit.length||v)rows.push({id:n.id,title:n.title,text,hit,v});
  }
  await new Promise(r=>setTimeout(r,0)); // keep the phone responsive
 }
 const worth=w=>Math.log(1+total/(seen.get(w)||1)),all=want.reduce((t,w)=>t+worth(w),0)||1;
 for(const r of rows)r.score=r.hit.reduce((t,w)=>t+worth(w),0)/all+r.v*0.6;
 rows.sort((a,b)=>b.score-a.score);
 const top=rows[0]?.score||0,used=new Map(),out=[];
 for(const r of rows){if(out.length>=most||r.score<Math.max(0.18,top*0.35))break;const k=used.get(r.id)||0;if(k>=each)continue;used.set(r.id,k+1);out.push({id:r.id,title:r.title,text:r.text});}
 return out;
}
