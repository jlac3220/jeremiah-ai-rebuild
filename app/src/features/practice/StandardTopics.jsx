import {useEffect,useState} from 'react';
import {STANDARD_TOPICS} from '../../core/practice/standardsPractice.js';
import {PASSAGE_ERROR,buildPassageItem,loadKjvChapter} from '../../core/practice/passageSource.js';

// Topics come from the standards registry: one per domain, with that domain's
// own Scripture list. A passage that is one of the lesson's verified verses is
// practiced from the lesson text (and its Ash voice). Any other passage is
// loaded from the KJV chapter source and refused if a verse is missing.
export default function StandardTopics({onStart,loadChapter=loadKjvChapter}){
 const [familyId,setFamilyId]=useState(STANDARD_TOPICS[0]?.id);
 const [openTopic,setOpenTopic]=useState(null);
 const [picked,setPicked]=useState(null); // passage
 const [result,setResult]=useState(null); // {key,item}|{key,error}
 const [all,setAll]=useState(false);
 const family=STANDARD_TOPICS.find(f=>f.id===familyId)||STANDARD_TOPICS[0];
 const key=picked?picked.reference:null;
 useEffect(()=>{
  if(!picked||picked.verified)return;
  let live=true;
  loadChapter(picked.book,picked.chapter).then(data=>{
   if(!live)return;
   if(data.error)setResult({key:picked.reference,error:data.error});
   else{const b=buildPassageItem({book:picked.book,chapter:picked.chapter,from:picked.from,to:picked.to,verses:data.verses});setResult({key:picked.reference,...b});}
  });
  return ()=>{live=false;};
 },[picked,loadChapter]);
 const shown=picked?.verified?{key,item:picked.verified}:result?.key===key?result:null;
 if(!family)return null;

 return <section className="pwj-topics" aria-labelledby="pwj-topics-title">
  <div className="pwj-section-head">
   <p className="pwj-eyebrow">From the standards</p>
   <h2 id="pwj-topics-title">Scripture by topic</h2>
  </div>
  {STANDARD_TOPICS.length>1&&<div className="pwj-seg" role="group" aria-label="Standards">
   {STANDARD_TOPICS.map(f=><button key={f.id} type="button" aria-pressed={f.id===family.id} onClick={()=>{setFamilyId(f.id);setOpenTopic(null);setPicked(null);setAll(false);}}>{f.title}</button>)}
  </div>}
  <ul className="pwj-topic-list">
   {(all?family.topics:family.topics.slice(0,6)).map(t=>{
    const open=openTopic===t.id;
    return <li key={t.id} className={'pwj-topic'+(open?' is-open':'')}>
     <button type="button" className="pwj-topic-head" aria-expanded={open} onClick={()=>{setOpenTopic(open?null:t.id);setPicked(null);}}>
      <span className="pwj-topic-id">{t.id}</span>
      <span className="pwj-topic-title">{t.title}</span>
      <span className="pwj-topic-tag">{t.lesson?'Lesson':'Verses only'}</span>
     </button>
     {open&&<div className="pwj-topic-body">
      {!t.lesson&&<p className="pwj-sub">Memory verses from this standard. The lesson for it is not built yet.</p>}
      <div className="pwj-chips" role="group" aria-label={`Passages for ${t.id}`}>
       {t.passages.map(p=><button key={p.reference} type="button" aria-pressed={picked?.reference===p.reference} onClick={()=>setPicked(p)}>{p.reference}</button>)}
      </div>
      {picked&&!shown&&<p className="pwj-sub" role="status">Opening {picked.reference}…</p>}
      {shown?.error&&<p className="pwj-notice" role="alert">{PASSAGE_ERROR[shown.error]||PASSAGE_ERROR.source}</p>}
      {shown?.item&&<figure className="pwj-preview" aria-label="Passage preview">
       <figcaption><span className="pwj-eyebrow">You will say</span><strong>{shown.item.reference}</strong><span className="pwj-kjv">KJV</span></figcaption>
       <blockquote>{shown.item.verses?shown.item.verses.map(v=><span key={v.verse}><sup>{v.verse}</sup>{v.text} </span>):shown.item.kjvText}</blockquote>
       {shown.item.passage&&<p className="pwj-voice-note">Jeremiah shows the reference and hints for this passage on screen; he does not speak them yet.</p>}
       <div className="pwj-actions">
        <button type="button" className="pwj-primary" onClick={()=>onStart(shown.item,false)}>Practice this</button>
        <button type="button" className="pwj-link" onClick={()=>onStart(shown.item,true)}>Practice by typing</button>
       </div>
      </figure>}
     </div>}
    </li>;
   })}
  </ul>
  {!all&&family.topics.length>6&&<button type="button" className="pwj-link" onClick={()=>setAll(true)}>Show all {family.topics.length} topics</button>}
 </section>;
}
