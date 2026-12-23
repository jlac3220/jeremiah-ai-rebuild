// Small pure helpers for sermon notes (tested offline).
import {parseSpokenReference,parseReadingReference} from '../live/liveNavigation.js';

// A passage the preacher named -> what the app can open, or null.
export function verseLink(reference){
 const p=parseSpokenReference(reference);
 if(p)return {reference:p.reference,practice:true,open:{book:p.book.name,chapter:p.chapter,verse:p.from,endVerse:p.to}};
 const r=parseReadingReference(reference);
 return r?{reference:r.reference,practice:false,open:{book:r.book,chapter:r.chapter,verse:r.verse,endVerse:r.verse}}:null;
}
export const clock=ms=>{const s=Math.max(0,Math.floor(ms/1000)),h=Math.floor(s/3600),m=Math.floor(s/60)%60,p=n=>String(n).padStart(2,'0');return h?`${h}:${p(m)}:${p(s%60)}`:`${m}:${p(s%60)}`;};
export const lengthOf=ms=>ms<60000?'under a minute':`${Math.round(ms/60000)} min`;
export const dayOf=at=>new Date(at).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
// Preachers already on your notes, most recent first.
export const preachersOf=notes=>[...new Map([...notes].sort((a,b)=>b.createdAt-a.createdAt).map(n=>n.preacher?.trim()).filter(Boolean).map(p=>[p.toLowerCase(),p]).reverse()).values()].reverse().slice(0,6);
export function notesAsText(n){
 return [n.title,[n.preacher,dayOf(n.createdAt)].filter(Boolean).join(' · '),'',n.summary,
  n.points?.length?'\nMain points':'',...(n.points||[]).map(p=>'• '+p),
  n.verses?.length?'\nScriptures':'',...(n.verses||[]).map(v=>'• '+(verseLink(v.reference)?.reference||v.reference)+(v.why?': '+v.why:''))].filter((l,i)=>l||i===2).join('\n');
}
// Why notes could not be made, in plain words. The recording is always safe.
export function problemText(reason){
 return {
  'owner-only':'Confirm it’s you, then Jeremiah can write the notes.',
  offline:'No internet right now. The recording is saved; try again when you’re connected.',
  budget:'Today’s limit for Jeremiah’s voice and notes is used up. The recording is saved; try again tomorrow.',
  'too-short':'There wasn’t enough speech in this recording to make notes.',
  off:'Notes aren’t switched on for this web address. The recording is saved on this device.',
 }[reason]||`The notes didn’t finish${reason?` (${reason})`:''}. The recording is saved; try again.`;
}
