// What someone just told him, on this device until they send it or throw it away.
import {tidyLines} from '../ask-jeremiah/conversation.js';
const KEY='jeremiah.feedbackDraft.v1';
export const spoken=lines=>tidyLines(lines).map(m=>({who:m.role==='user'?'you':'jeremiah',text:m.text}));
export const saidSomething=lines=>lines.some(l=>l.who==='you'&&/\w/.test(l.text));
export function readDraft(box){try{const d=JSON.parse(box.getItem(KEY));return Array.isArray(d?.lines)&&saidSomething(d.lines)?d:null;}catch{return null;}}
export function keepDraft(box,draft){try{if(draft)box.setItem(KEY,JSON.stringify(draft));else box.removeItem(KEY);}catch{/* this visit only */}}
// For the owner to read, copy or paste to Claude.
export function feedbackText(f){
 const n=f.notes,part=(t,x)=>x?.length?[t,...x.map(v=>'- '+v)]:[];
 return [`Feedback${f.by?' from '+f.by:''}, ${new Date(f.at).toLocaleDateString()}, ${f.minutes} min`,...(n?[n.gist,...part('Helped:',n.helped),...part('Trouble:',n.trouble),...part('Wants:',n.wants)]:[]),'','What was said:',...f.lines.map(l=>(l.who==='you'?`THEM${l.page?` (${l.page})`:''}: `:'JEREMIAH: ')+l.text)].join('\n');
}
