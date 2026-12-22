import {useRef,useState} from 'react';
import {BIBLE_BOOKS} from '../../core/bible/bibleCatalog';
import {logChapters,isRead,undoChapters} from '../../core/bible/bibleReading';

export default function LogRange({reading,setReading,book,chapter,compact=false,onChange}){
 const dialog=useRef(null);
 const [name,choose]=useState(book);
 const [first,start]=useState(chapter), [last,end]=useState(chapter);
 const [receipt,save]=useState(null);
 const current=BIBLE_BOOKS.find(b=>b.name===name)||BIBLE_BOOKS[0];
 const chapters=Array.from({length:current.chapters},(_,i)=>i+1);
 const range=current.name+' '+first+(last===first?'':'–'+last);
 const count=chapters.filter(ch=>ch>=first&&ch<=last&&!isRead(reading,current.name,ch)).length;
 function show(){
  choose(book);start(chapter);end(chapter);save(null);dialog.current?.showModal();
 }
 function log(){
  const result=logChapters(reading,current,first,last);
  if(!result.added.length)return;
  onChange?.();
  save({book:current.name,added:result.added,pending:reading.pending,count:result.added.length,range});
  setReading(result.reading);
 }
 return <>
  <button type="button" aria-label={compact?'Log chapters':'Add chapters you read in another Bible'} className={compact?'log-compact':'log-range'} aria-haspopup="dialog" onClick={show}>
   {!compact&&<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6l2 2 4-5M4 16l2 2 4-5M13 6h8m-8 10h8"/></svg>}
   {compact?'Log':'Add chapters'}
  </button>
  <dialog className="jeremiah-sheet range-sheet" ref={dialog} aria-label="Add chapters you read" onClick={e=>{if(e.target===dialog.current)dialog.current.close()}}>
   <div className="ember-inside">
    <div className="ember-line"><h2>{receipt?'Chapters added':'Add chapters you read'}</h2>
     <button type="button" aria-label="Close" onClick={()=>dialog.current.close()}>×</button>
    </div>
    {receipt?<div className="range-result" role="status">
     <strong>✓ {receipt.range}</strong>
     <p>{receipt.count} new {receipt.count===1?'chapter':'chapters'} added. Your reading place is unchanged.</p>
     <button type="button" className="range-submit" onClick={()=>dialog.current.close()}>Done</button>
     <button type="button" className="range-undo" onClick={()=>{setReading(undoChapters(reading,receipt));save(null)}}>Undo this entry</button>
    </div>:<>
     <p>These chapters count toward today. Your bookmark stays in place.</p>
     <label>Book<select value={name} onChange={e=>{choose(e.target.value);start(1);end(1)}}>
      {BIBLE_BOOKS.map(b=><option key={b.name}>{b.name}</option>)}</select></label>
     <div className="range-inputs">
      <label>From chapter<select value={first} onChange={e=>{const n=Number(e.target.value);start(n);end(n)}}>
       {chapters.map(n=><option key={n}>{n}</option>)}</select></label>
      <label>Through<select value={last} onChange={e=>end(Number(e.target.value))}>
       {chapters.slice(first-1).map(n=><option key={n}>{n}</option>)}</select></label>
     </div>
     <small>{count?count+' new '+(count===1?'chapter':'chapters'):'You already have '+(first===last?'this chapter':'these chapters')}</small>
     <button type="button" className="range-submit" onClick={log} disabled={!count}>Add {range}</button>
    </>}
   </div>
  </dialog>
 </>;
}
