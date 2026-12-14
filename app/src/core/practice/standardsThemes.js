// Practice by topic (owner, Dec 14 2026: "I also want by topic … Shema /
// Baptism / Tongues … etc"). A topic is only a way to find verses: it
// gathers Scripture entries that the standards themselves list (og.json,
// nb.json: each domain's scripture, with its excerpt and stated function)
// whose reference or text mentions the topic. No verse is added here, and
// every verse keeps the standard it came from, so it traces to its source.
import {STANDARD_FAMILIES,parseStandardReference,verifiedItemFor} from './standardsPractice.js';
import {MAX_PASSAGE_VERSES} from './passageSource.js';

export const THEMES=Object.freeze([
 {id:'shema',label:'Shema',match:/\bshema\b|deut(?:eronomy)?\.?\s*6:4/i},
 {id:'one-god',label:'One God',match:/\bone god\b|\bone lord\b|\bmonothe/i},
 {id:'name',label:'Name of Jesus',match:/\bname of (?:jesus|the lord jesus)\b|\bin (?:the|his) name\b/i},
 {id:'repentance',label:'Repentance',match:/\brepent/i},
 {id:'baptism',label:'Baptism',match:/\bbapti(?:sm|ze|zed|zeth|zing)\b/i},
 {id:'holy-ghost',label:'Holy Ghost',match:/\bholy (?:ghost|spirit)\b/i},
 {id:'tongues',label:'Tongues',match:/\btongues\b/i},
 {id:'pentecost',label:'Pentecost',match:/\bpentecost/i},
 {id:'new-birth',label:'New Birth',match:/\bborn again\b|\bborn of (?:water|the spirit)\b|\bnew birth\b/i},
].map(Object.freeze));

const keyOf=p=>`${p.book.osis}.${p.chapter}.${p.from}-${p.to}`;
const textOf=s=>[s.reference,s.excerpt,s.function].filter(Boolean).join(' ');

// Passages for one theme, in registry order (OG before NB), each passage once,
// with every standard that lists it.
export function themePassages(theme){
 const byKey=new Map();
 for(const fam of STANDARD_FAMILIES)for(const d of fam.domains||[])for(const s of d.scripture||[]){
  if(!theme.match.test(textOf(s)))continue;
  const p=parseStandardReference(s.reference);
  if(!p||p.to-p.from+1>MAX_PASSAGE_VERSES)continue;
  const k=keyOf(p);
  if(!byKey.has(k))byKey.set(k,{...p,sourceReference:s.reference,verified:verifiedItemFor(p),standards:[]});
  const entry=byKey.get(k);
  if(!entry.standards.includes(d.id))entry.standards.push(d.id);
 }
 return [...byKey.values()];
}

export const THEME_INDEX=Object.freeze(THEMES.map(t=>Object.freeze({...t,passages:Object.freeze(themePassages(t))})).filter(t=>t.passages.length));
