// A link -> its words -> ideas. Saved on this device after every step, so a long
// episode picks up where it stopped.
import {getNote,putNote} from '../notes/notesStore.js';
const ENDPOINT='/api/jeremiah/live-voice?action=extract-';
export async function ask(action,body){
 let r;
 try{r=await fetch(ENDPOINT+action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});}
 catch{throw Object.assign(new Error('offline'),{reason:'offline'});}
 const j=await r.json().catch(()=>({}));
 if(!r.ok||!j.ok)throw Object.assign(new Error('failed'),{reason:j.reason||String(r.status)});
 return j;
}
export const PROBLEMS={
 'owner-only':'Confirm it’s you first.',offline:'No internet right now. Try again when you’re connected.',
 link:'That doesn’t look like a web link. Copy the whole link and paste it again.',
 youtube:'I can’t open YouTube links. If the same teaching is a podcast or on a web page, use that link.',
 spotify:'I couldn’t match that Spotify show. Try the show’s link from Apple Podcasts, or its own website.',
 'no-audio':'I couldn’t find an episode there. Try the link to the show, or to one episode.',
 'audio-kind':'I can’t open that kind of sound file. Try the same episode from another podcast site.',
 'too-long':'That recording is too long to open.',pdf:'I can’t read PDFs here. Send the PDF to Claude instead.',
 blocked:'That site won’t let the app open it. It may need a sign-in.',gone:'That page isn’t there any more. Check the link.',
 'not-words':'I couldn’t find enough to read on that page.','too-short':'There weren’t enough words there to work with.',
 slow:'That site took too long to answer. Try again.',unreachable:'I couldn’t open that link. Check it and try again.',
 budget:'Today’s limit for Jeremiah is used up. Your place is saved. Try again tomorrow.',
};
export const problem=r=>PROBLEMS[r]||`That didn’t finish${r?` (${r})`:''}. Your place is saved. Try again.`;
export const newItem=(found,link)=>({id:'x'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),folder:'Links',kind:found.kind,link,title:found.title,source:found.source||'',audio:found.audio||'',ms:(found.seconds||0)*1000,createdAt:Date.now(),texts:found.kind==='page'?[found.text]:[],parts:found.kind==='page'?1:0,state:'saved',reason:''});

const running=new Map();
export const isRunning=id=>running.has(id);
// Each finished part is saved, so the page reads progress from the saved item.
export function runItem(id){
 if(!running.has(id))running.set(id,(async()=>{
  const save=async patch=>{const now=await getNote(id);if(!now)throw Object.assign(new Error('deleted'),{reason:'deleted'});const next={...now,...patch};await putNote(next);return next;};
  try{
   let n=await save({reason:''});
   const words=async part=>{const r=await ask('words',{audio:n.audio,part});const now=await getNote(id);if(!now)throw Object.assign(new Error('deleted'),{reason:'deleted'});
    const texts=[...now.texts];for(let i=texts.length;i<r.parts;i++)texts[i]=null;texts[part]=r.text;n={...now,texts,parts:r.parts};await putNote(n);};
   if(n.kind==='audio'){
     if(!n.parts)await words(0);
    for(let i=0;i<n.parts;i++)if(typeof n.texts[i]!=='string')await words(i);
   }
   const {ideas}=await ask('ideas',{title:n.title,words:n.texts.join('\n')});
   await save({ideas,state:'done'});
  }catch(e){if(e?.reason!=='deleted')await save({reason:e?.reason||'storage'}).catch(()=>{});throw e;}
  finally{running.delete(id);}
 })());
 return running.get(id);
}
export const GROUPS=[['adds','Worth a look','It fits your standards and brings something more.'],['differs','Doesn’t match your standards','Know it, but don’t teach it as it is.'],['has','You already teach this',''],['outside','Outside One God and New Birth','']];
export function ideasAsText(n){
 const out=[n.title,[n.ideas.who,n.source].filter(Boolean).join(' · '),n.link,'',n.ideas.summary];
 for(const [fit,name] of GROUPS){const l=n.ideas.points.filter(p=>p.fit===fit);if(!l.length)continue;out.push('',name);
  for(const p of l)out.push('• '+p.point+(p.verses.length?` (${p.verses.join('; ')})`:'')+(p.standards.length?` [${p.standards.map(s=>s.id).join(', ')}]`:''),...(p.note?['  '+p.note]:[]),...(p.check?['  Check first: '+p.check]:[]),...(p.close?['  Too close to their words. Say it fresh.']:[]));}
 return out.filter((l,i)=>l||out[i-1]).join('\n');
}
