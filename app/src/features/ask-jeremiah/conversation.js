// One conversation with Jeremiah, talking or typing (owner, Dec 23 2026: "Ask
// and Live are one and the same… just an area for the conversation… like a
// coffee shop"). Ask shows it, typed questions add to it, and what is said on a
// Live call is written into it as it is said. Kept for this visit only.
import {writeReferences} from '../../core/bible/spokenReference.js';
const KEY='jeremiah.ask.messages.v1',KEEP=60;
const session=()=>{try{return window.sessionStorage;}catch{return null;}};
function restore(){
 try{
  const saved=JSON.parse(session()?.getItem(KEY)||'[]');
  return Array.isArray(saved)?saved.filter(m=>['user','assistant'].includes(m?.role)&&typeof m.text==='string').slice(-KEEP):[];
 }catch{return [];}
}
let messages=restore();
const listeners=new Set();
function change(next){
 messages=next.slice(-KEEP);
 try{session()?.setItem(KEY,JSON.stringify(messages));}catch{/* optional */}
 listeners.forEach(f=>f());
}
export const getConversation=()=>messages;
export const subscribeConversation=f=>{listeners.add(f);return()=>{listeners.delete(f);};};

let count=0;
export function addMessage(message){
 const id=message.id||`${Date.now()}-${++count}`;
 change([...messages,{...message,id}]);
 // Whatever is said next on a call belongs after this.
 if(call)call.parts.push({key:`${call.id}.${call.parts.length}`,from:call.lines.length});
 return id;
}
export const updateMessage=(id,patch)=>change(messages.map(m=>m.id===id?{...m,...patch}:m));
export const removeMessage=id=>change(messages.filter(m=>m.id!==id));
export function clearConversation(){change([]);if(call)call.parts=[{key:`${call.id}.${call.parts.length}`,from:call.lines.length}];}
// What the other way of talking needs to know: who said it, and the words.
export const recentTurns=()=>messages.slice(-12).map(m=>({role:m.role,text:m.text}));
export const conversationText=()=>messages.map(m=>(m.role==='user'?'You':'Jeremiah')+'\n'+m.text+(m.verses?.length?`\n${m.verses.join('; ')} (KJV)`:'')+(m.flag?`\n(${m.flag})`:'')).join('\n\n');

// ---------------- a Live call ----------------
// The two talk over each other, and the words arrive in scraps ("teach" /
// "Yeah" / "baptism as a necessary,"). His sentence is put back together, with
// what was said over it just after. No word is dropped or changed.
const extras=(m,l)=>{if(l.flag)m.flag=l.flag;if(l.verses?.length)m.verses=[...new Set([...(m.verses||[]),...l.verses])];};
export function tidyLines(lines){
 const out=[];
 const unfinished=s=>!/[.!?\u2026]["\u201d\u2019']?$/.test(s.trim());
 const joins=(a,b)=>/^[\s,.;:!?]/.test(b)?a+b.replace(/\s+/g,' '):a.replace(/\s+$/,'')+' '+b.trim();
 for(const l of lines){
  // The transcript also notes sounds, "[sigh ]": those are not their words.
  const text=l.text.replace(/\[[^\]]{0,24}(\]|$)/g,' ').replace(/\s+/g,' ');if(!text.trim())continue;
  const role=l.who==='you'?'user':'assistant';
  const last=out.at(-1);
  if(last?.role===role){last.text=joins(last.text,text);extras(last,l);last.ended=l.ended;continue;}
  const his=role==='assistant'&&out.at(-2)?.role==='assistant'?out.at(-2):null;
  // Still the same breath, whatever the next word is ("there's only one" / "God.").
  const soon=(m,ms)=>l.began-m.ended<ms;
  if(his&&(/^\s*[.,;:!?]/.test(text)||unfinished(his.text)&&(/^\s*[a-z"\u201c]/.test(text)||soon(his,1500)))){his.text=joins(his.text,text);extras(his,l);his.ended=l.ended;continue;}
  // Theirs too, when he spoke before they were done ("Is there" / "only a").
  const theirs=role==='user'&&out.at(-2)?.role==='user'?out.at(-2):null;
  if(theirs&&unfinished(theirs.text)&&/^\s*[a-z]/.test(text)&&soon(theirs,4000)){theirs.text=joins(theirs.text,text);theirs.ended=l.ended;continue;}
  const m={role,text,ended:l.ended};extras(m,l);out.push(m);
 }
 // Two of theirs can now sit side by side; keep them as one.
 return out.map(m=>{const said={...m,text:m.text.trim()};delete said.ended;return said;});
}
let call=null;
export function startCall(){const id='live'+Date.now().toString(36)+(++count);call={id,lines:[],parts:[{key:id+'.0',from:0}]};}
export function callLines(lines){
 if(!call)return;
 call.lines=lines;
 // A tap by mistake, or "open Acts 2" before a word is said: nothing to keep.
 if(!lines.some(l=>l.who==='you'&&l.text.trim()))return;
 let next=messages;
 call.parts.forEach((part,i)=>{
  const said=tidyLines(lines.slice(part.from,call.parts[i+1]?.from??lines.length)).map((m,n)=>({...m,...(m.role==='assistant'?{text:writeReferences(m.text)}:{}),id:`${part.key}.${n}`,live:true}));
  const mine=m=>String(m.id).startsWith(part.key+'.');
  const at=next.findIndex(mine);
  if(at>=0){const rest=next.filter(m=>!mine(m));next=[...rest.slice(0,at),...said,...rest.slice(at)];}
  else if(said.length&&!part.shown)next=[...next,...said];
  if(said.length)part.shown=true;
 });
 change(next);
}
export function endCall(){call=null;}
