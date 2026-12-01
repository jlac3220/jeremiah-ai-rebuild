import {useEffect,useMemo,useState} from 'react';
import {BOOKS,MAX_PASSAGE_VERSES,PASSAGE_ERROR,buildPassageItem,loadKjvChapter} from '../../core/practice/passageSource.js';

// Choose any contiguous KJV passage: book, chapter, then first and last verse.
// The preview shows exactly the words that will be checked. Nothing is typed
// in or filled in: if the source can't supply every verse, Start stays off.
export default function PassagePicker({initial,onStart,onCancel,loadChapter=loadKjvChapter}){
 const [testament,setTestament]=useState(initial?.book?.testament||'NT');
 const [book,setBook]=useState(initial?.book||null);
 const [chapter,setChapter]=useState(initial?.chapter||null);
 const [range,setRange]=useState(initial?.range||null); // {from,to}
 // Chapter text is stored with the request it answers, so a stale reply is never shown.
 const [loaded,setLoaded]=useState(null); // {key, data: {verses}|{error}}
 const [retry,setRetry]=useState(0);
 const key=book&&chapter?`${book.osis}.${chapter}.${retry}`:null;
 useEffect(()=>{
  if(!key)return;
  let live=true;
  loadChapter(book,chapter).then(data=>{if(live)setLoaded({key,data});});
  return ()=>{live=false;};
 },[key,book,chapter,loadChapter]);
 const chapterData=key&&loaded?.key===key?loaded.data:null;
 const loading=Boolean(key)&&!chapterData;

 const books=useMemo(()=>BOOKS.filter(b=>b.testament===testament),[testament]);
 const verseNumbers=chapterData?.verses?.map(v=>v.verse)||[];
 const built=useMemo(()=>book&&chapter&&range&&chapterData?.verses?buildPassageItem({book,chapter,from:range.from,to:range.to,verses:chapterData.verses}):null,[book,chapter,range,chapterData]);

 const tapVerse=n=>{
  // First tap picks one verse; a second tap after it extends to a range.
  if(!range||range.to!==range.from||n<range.from)setRange({from:n,to:n});
  else if(n===range.from)setRange(null);
  else setRange({from:range.from,to:n});
 };
 const inRange=n=>range&&n>=range.from&&n<=range.to;
 const tooFar=n=>range&&range.from===range.to&&n>range.from&&n-range.from+1>MAX_PASSAGE_VERSES;

 return <section className="pwj-picker" aria-labelledby="pwj-picker-title">
  <div className="pwj-picker-head">
   <p className="pwj-eyebrow">Your choice</p>
   <h2 id="pwj-picker-title">Choose a passage</h2>
   <p className="pwj-sub">Any book, any chapter, up to {MAX_PASSAGE_VERSES} verses in a row. King James Version.</p>
  </div>

  <ol className="pwj-steps">
   <li className={'pwj-step'+(book?' is-done':' is-open')}>
    <div className="pwj-step-title"><span className="pwj-step-n" aria-hidden="true">1</span><h3>Book</h3>{book&&<button type="button" className="pwj-chip-change" onClick={()=>{setBook(null);setChapter(null);setRange(null);}}>{book.name} · change</button>}</div>
    {!book&&<>
     <div className="pwj-seg" role="group" aria-label="Testament">
      {[['OT','Old Testament'],['NT','New Testament']].map(([k,label])=><button key={k} type="button" aria-pressed={testament===k} onClick={()=>setTestament(k)}>{label}</button>)}
     </div>
     <div className="pwj-books">{books.map(b=><button key={b.osis} type="button" onClick={()=>{setBook(b);setChapter(b.chapters===1?1:null);setRange(null);}}>{b.name}</button>)}</div>
    </>}
   </li>

   {book&&<li className={'pwj-step'+(chapter?' is-done':' is-open')}>
    <div className="pwj-step-title"><span className="pwj-step-n" aria-hidden="true">2</span><h3>Chapter</h3>{chapter&&book.chapters>1&&<button type="button" className="pwj-chip-change" onClick={()=>{setChapter(null);setRange(null);}}>Chapter {chapter} · change</button>}</div>
    {!chapter&&<div className="pwj-grid" role="group" aria-label={`Chapters of ${book.name}`}>
     {Array.from({length:book.chapters},(_,i)=>i+1).map(n=><button key={n} type="button" onClick={()=>{setChapter(n);setRange(null);}} aria-label={`Chapter ${n}`}>{n}</button>)}
    </div>}
   </li>}

   {book&&chapter&&<li className="pwj-step is-open">
    <div className="pwj-step-title"><span className="pwj-step-n" aria-hidden="true">3</span><h3>Verses</h3></div>
    {loading&&<p className="pwj-sub" role="status">Opening {book.name} {chapter}…</p>}
    {chapterData?.error&&<p className="pwj-notice" role="alert">{PASSAGE_ERROR[chapterData.error]||PASSAGE_ERROR.source} {chapterData.error!=='scope'&&<button type="button" className="pwj-link" onClick={()=>setRetry(r=>r+1)}>Try again</button>}</p>}
    {verseNumbers.length>0&&<>
     <p className="pwj-sub">Tap the first verse, then the last verse.</p>
     <div className="pwj-grid" role="group" aria-label={`Verses of ${book.name} ${chapter}`}>
      {verseNumbers.map(n=><button key={n} type="button" className={inRange(n)?'is-on':''} aria-pressed={Boolean(inRange(n))} disabled={Boolean(tooFar(n))} onClick={()=>tapVerse(n)} aria-label={`Verse ${n}`}>{n}</button>)}
     </div>
    </>}
   </li>}
  </ol>

  {built?.error&&<p className="pwj-notice" role="alert">{PASSAGE_ERROR[built.error]}</p>}
  {built?.item&&<figure className="pwj-preview" aria-label="Passage preview">
   <figcaption><span className="pwj-eyebrow">You will say</span><strong>{built.item.reference}</strong><span className="pwj-kjv">KJV</span></figcaption>
   <blockquote>{built.item.verses.map(v=><span key={v.verse}><sup>{v.verse}</sup>{v.text} </span>)}</blockquote>
  </figure>}

  <div className="pwj-actions">
   <button type="button" className="pwj-primary" disabled={!built?.item} onClick={()=>onStart(built.item,false,{book,chapter,range})}>Start practice</button>
   <button type="button" className="pwj-quiet" disabled={!built?.item} onClick={()=>onStart(built.item,true,{book,chapter,range})}>Practice by typing</button>
   <button type="button" className="pwj-link" onClick={onCancel}>Back</button>
  </div>
 </section>;
}
