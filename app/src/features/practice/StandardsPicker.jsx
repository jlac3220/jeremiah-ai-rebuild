import {useDeferredValue,useEffect,useMemo,useState} from 'react';
import {STANDARD_TOPICS} from '../../core/practice/standardsPractice.js';
import {THEME_INDEX} from '../../core/practice/standardsThemes.js';
import {groupedSearch,loadBibleText,searchBibleText} from '../../core/practice/bibleSearch.js';
import {PASSAGE_ERROR,buildPassageItem,loadKjvChapter} from '../../core/practice/passageSource.js';

// What you believe, step by step (owner, Dec 14 2026: "make picking practice
// by standard progressive … pick OG / NB then list the subjects"), plus
// "by topic". Plain rows like the Lessons screen; no icons.
//   study  -> subjects (domains) -> verses -> start
//   topic  -> verses -> start
export default function StandardsPicker({mode='study',onStart,onBack,loadChapter=loadKjvChapter}){
 // mode 'study': studies -> subjects -> verses. mode 'topic': topics -> verses
 // (owner, Dec 14 2026: "by topic should have its own progression").
 const [path,setPath]=useState([]); // [] | [{kind:'study',id}] | [{study},{kind:'subject',id}] | [{kind:'theme',id}]
 const [opening,setOpening]=useState(null);
 const [error,setError]=useState(null);
 const [query,setQuery]=useState('');
 const [bible,setBible]=useState(null); // null | 'loading' | 'error' | text
 const [moreNone,setMoreNone]=useState(30);
 const q=useDeferredValue(query);
 const searching=mode==='search'&&q.trim().length>=2;
 const loadBible=()=>{
  if(bible&&bible!=='error')return;
  setBible('loading');
  loadBibleText().then(setBible,()=>setBible('error'));
 };
 const bibleReady=bible&&typeof bible==='object';
 const found=useMemo(()=>searching?groupedSearch(q,bibleReady?searchBibleText(bible,q):null):null,[searching,q,bible,bibleReady]);
 const at=path[path.length-1];
 const study=path[0]?.kind==='study'?STANDARD_TOPICS.find(f=>f.id===path[0].id):null;
 const subject=at?.kind==='subject'?study?.topics.find(t=>t.id===at.id):null;
 const theme=at?.kind==='theme'?THEME_INDEX.find(t=>t.id===at.id):null;
 useEffect(()=>{try{window.scrollTo(0,0);}catch{/* ignore */}},[path]);
 const back=()=>{setError(null);if(path.length)setPath(path.slice(0,-1));else onBack?.();};

 // Where the verse was picked from, so the Practice card can say so.
 const sourceOf=p=>({standards:subject?[subject.id]:(p.standards||[]),topic:theme?theme.label:(mode==='search'?(p.topics||[])[0]||null:null),study:study?study.id:null,search:mode==='search'?query.trim():null});
 async function start(p){
  setError(null);
  if(p.verified){onStart(p.verified,sourceOf(p));return;}
  setOpening(p.reference);
  const data=await loadChapter(p.book,p.chapter);
  setOpening(null);
  if(data.error){setError(PASSAGE_ERROR[data.error]||PASSAGE_ERROR.source);return;}
  const built=buildPassageItem({book:p.book,chapter:p.chapter,from:p.from,to:p.to,verses:data.verses});
  if(built.error){setError(PASSAGE_ERROR[built.error]||PASSAGE_ERROR.source);return;}
  onStart(built.item,sourceOf(p));
 }
 const row=(key,title,sub,onClick,tag)=><li key={key}><button type="button" className="pm-link" onClick={onClick}>
  <span className="pm-link-title">{title}</span>
  {sub&&<span className="pm-link-sub">{sub}</span>}
  <span className="pm-link-chev" aria-hidden="true">{tag||'›'}</span>
 </button></li>;
 const verses=list=><ul className="pm-links" aria-label="Verses">{list.map(p=>row(p.reference,p.reference,
  (p.standards||[]).length?p.standards.join(' · '):p.verified?'Lesson verse':null,()=>start(p)))}</ul>;

 return <section className="sp" aria-label="What you believe">
  <button type="button" className="pwj-back" onClick={back}>← {path.length?'Back':'Practice home'}</button>
  <p className="pm-crumb">{[mode==='topic'?'By topic':mode==='search'?'Search by word':'What you believe',study&&`${study.id} · ${study.title}`,subject&&subject.id,theme&&theme.label].filter(Boolean).join('  ›  ')}</p>
  {!path.length&&mode==='study'&&<>
   <h2 className="sp-h">Choose a study</h2>
   <ul className="pm-links">{STANDARD_TOPICS.map(f=>row(f.id,f.title,`${f.topics.length} subjects`,()=>setPath([{kind:'study',id:f.id}])))}</ul>
  </>}
  {mode==='search'&&<>
   <h2 className="sp-h">Search by word</h2>
   <input className="sp-search" type="search" inputMode="search" autoFocus placeholder="Try water, name, born, one Lord…" aria-label="Search the Bible by word" value={query} onChange={e=>{setQuery(e.target.value);setError(null);setMoreNone(30);if(e.target.value.trim().length>=2)loadBible();}}/>
   {found&&<>
    {[['standards','In our standards','Each card names the standards that list the verse.'],['none','Elsewhere in the Bible','King James Version verses our standards don’t list.']].map(([g,label,note])=>{
     // A topic is a label on a standards verse, never a separate kind of verse.
     const list=g==='standards'?[...found.topic,...found.standard]:found.none;
     const count=g==='none'?(bibleReady?found.noneTotal:null):list.length;
     return <section key={g} className="sp-group" aria-label={label}>
      <h3 className="sp-group-h">{label} <span>{count==null?'…':count}</span></h3>
      <p className="sp-note">{note}</p>
      {g==='none'&&bible==='loading'&&<p className="sp-note" role="status">Searching the whole Bible…</p>}
      {g==='none'&&bible==='error'&&<p className="sp-note" role="alert">The whole Bible could not load. Standards results are still shown.</p>}
      {list.length>0&&<ul className="pm-links" aria-label={`${label} verses`}>{(g==='none'?list.slice(0,moreNone):list).map(p=><li key={p.key}><button type="button" className="pm-link" onClick={()=>start(p)}>
       <span className="pm-link-title">{p.reference}</span>
       {p.excerpt&&<span className="pm-link-sub sp-excerpt">“{p.excerpt}”</span>}
       {(p.standards.length>0||p.topics.length>0)&&<span className="pm-link-sub">{p.standards.length>0&&`Standards: ${p.standards.join(', ')}`}{p.topics.length>0&&` · ${p.topics.length===1?'Topic':'Topics'}: ${p.topics.join(', ')}`}{p.inVerse?'':' · in the standard’s note'}</span>}
       <span className="pm-link-chev" aria-hidden="true">›</span>
      </button></li>)}</ul>}
      {g==='none'&&list.length>moreNone&&<button type="button" className="pwj-link sp-more" onClick={()=>setMoreNone(n=>n+30)}>Show more</button>}
      {g==='none'&&bibleReady&&found.noneTotal>list.length&&list.length<=moreNone&&<p className="sp-note">Showing the first {list.length} of {found.noneTotal}. Add another word to narrow it.</p>}
      {count===0&&<p className="sp-note">No verses here.</p>}
     </section>;
    })}
   </>}
  </>}
  {!path.length&&mode==='topic'&&<>
   <h2 className="sp-h">Choose a topic</h2>
   <ul className="pm-links">{THEME_INDEX.map(t=>row(t.id,t.label,`${t.passages.length} ${t.passages.length===1?'verse':'verses'} from the standards`,()=>setPath([{kind:'theme',id:t.id}])))}</ul>
  </>}
  {study&&!subject&&<>
   <h2 className="sp-h">{study.title}</h2>
   <ul className="pm-links">{study.topics.map(t=>row(t.id,`${t.id} · ${t.title}`,`${t.passages.length} ${t.passages.length===1?'verse':'verses'}${t.lesson?' · lesson':''}`,()=>setPath([...path,{kind:'subject',id:t.id}])))}</ul>
  </>}
  {subject&&<><h2 className="sp-h">{subject.id} · {subject.title}</h2>{verses(subject.passages)}</>}
  {theme&&<><h2 className="sp-h">{theme.label}</h2><p className="sp-note">Verses the standards list on this topic. Each shows the standard it comes from.</p>{verses(theme.passages)}</>}
  {opening&&<p className="sp-note" role="status">Opening {opening}…</p>}
  {error&&<p className="pwj-notice" role="alert">{error}</p>}
 </section>;
}
