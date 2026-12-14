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

// Keyword search (owner, Dec 14 2026: "a keyword search for practice … any
// topic / standard verse with that word"). Searches the same standards
// Scripture entries: the reference, the KJV excerpt and the standard's stated
// function. Every word typed must appear (as the start of a word). Verses
// whose KJV words match come before those matched only by the standard's
// description. Nothing outside the standards is searched or added.
const escapeRe=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export function searchPassages(query,{limit=40}={}){
 const words=String(query||'').toLowerCase().replace(/[’']/g,'').split(/[^a-z0-9:]+/).filter(w=>w.length>=2);
 if(!words.length)return [];
 const res=words.map(w=>new RegExp(`\\b${escapeRe(w)}`,'i'));
 const clean=s=>String(s||'').replace(/[’']/g,'');
 const byKey=new Map();
 for(const fam of STANDARD_FAMILIES)for(const d of fam.domains||[])for(const s of d.scripture||[]){
  const scripture=clean(`${s.reference} ${s.excerpt||''}`);
  const all=`${scripture} ${clean(s.function)} ${clean(d.title)}`;
  if(!res.every(r=>r.test(all)))continue;
  const p=parseStandardReference(s.reference);
  if(!p||p.to-p.from+1>MAX_PASSAGE_VERSES)continue;
  const inVerse=res.every(r=>r.test(scripture));
  const k=keyOf(p);
  if(!byKey.has(k))byKey.set(k,{...p,sourceReference:s.reference,excerpt:s.excerpt||'',verified:verifiedItemFor(p),standards:[],inVerse:false});
  const entry=byKey.get(k);
  if(!entry.standards.includes(d.id))entry.standards.push(d.id);
  if(inVerse&&!entry.inVerse){entry.inVerse=true;entry.excerpt=s.excerpt||entry.excerpt;}
 }
 const list=[...byKey.values()];
 return [...list.filter(p=>p.inVerse),...list.filter(p=>!p.inVerse)].slice(0,limit);
}
