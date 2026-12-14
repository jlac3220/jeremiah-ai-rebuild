import {useEffect,useState} from 'react';
import {STANDARD_TOPICS} from '../../core/practice/standardsPractice.js';
import {THEME_INDEX} from '../../core/practice/standardsThemes.js';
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
 const at=path[path.length-1];
 const study=path[0]?.kind==='study'?STANDARD_TOPICS.find(f=>f.id===path[0].id):null;
 const subject=at?.kind==='subject'?study?.topics.find(t=>t.id===at.id):null;
 const theme=at?.kind==='theme'?THEME_INDEX.find(t=>t.id===at.id):null;
 useEffect(()=>{try{window.scrollTo(0,0);}catch{/* ignore */}},[path]);
 const back=()=>{setError(null);if(path.length)setPath(path.slice(0,-1));else onBack?.();};

 // Where the verse was picked from, so the Practice card can say so.
 const sourceOf=p=>({standards:subject?[subject.id]:(p.standards||[]),topic:theme?theme.label:null,study:study?study.id:null});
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
  <p className="pm-crumb">{[mode==='topic'?'By topic':'What you believe',study&&`${study.id} · ${study.title}`,subject&&subject.id,theme&&theme.label].filter(Boolean).join('  ›  ')}</p>
  {!path.length&&mode==='study'&&<>
   <h2 className="sp-h">Choose a study</h2>
   <ul className="pm-links">{STANDARD_TOPICS.map(f=>row(f.id,f.title,`${f.topics.length} subjects`,()=>setPath([{kind:'study',id:f.id}])))}</ul>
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
