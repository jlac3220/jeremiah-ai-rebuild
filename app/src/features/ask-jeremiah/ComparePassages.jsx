import {hasReference} from '../../core/bible/hasReference.js';
import {useRef,useState} from 'react';
import {parseStandardReference} from '../../core/practice/standardsPractice';
import {loadKjvChapter} from '../../core/practice/passageSource';

const example=['Deuteronomy 6:4','Mark 12:29'];
export async function compareVerse(ref){
 const p=parseStandardReference(ref);
 if(!p||p.from!==p.to||p.from<1)throw Error('Use one verse per field, such as John 3:5.');
 const result=await loadKjvChapter(p.book,p.chapter);
 if(result.error)throw Error('Could not load '+p.reference+'. Check the reference and try again.');
 const verse=result.verses.find(v=>v.verse===p.from);
 if(!verse)throw Error('Verse not found. Check '+p.reference+'.');
 return {reference:p.reference,text:verse.text.replace(/\s+([,.:;!?])/g,'$1')};
}
export default function ComparePassages({draft,setDraft,limit,onReturn}){
 const ref=useRef(null);
 const serial=useRef(0);
 const [pair,setPair]=useState([]);
 const [refs,setRefs]=useState(example);
 const [editing,edit]=useState(false);
 const [loading,wait]=useState(false);
 const [error,warn]=useState('');
 async function lookup(e){
  e?.preventDefault();
  const request=++serial.current;
  warn('');wait(true);
  try{
   const verses=await Promise.all(refs.map(compareVerse));
   if(serial.current===request){setPair(verses);edit(false)}
  }catch(err){if(serial.current===request){warn(err.message);edit(true)}}
  finally{if(serial.current===request)wait(false)}
 }
 function close(){ref.current.close();onReturn()}
 const extra=pair.filter(x=>!hasReference(draft,x.reference)).map(x=>x.reference).join(' and ');
 const proposed=draft.trim()?draft+(extra?' ('+extra+')':''):'How do '+extra+' connect?';
 return <div className="compare">
  <button type="button" className="compare-toggle" aria-haspopup="dialog" onClick={()=>{ref.current.showModal();if(!pair.length)lookup()}}>
   <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 4h7v16H3zM14 4h7v16h-7z"/></svg>
   Compare verses
  </button>
  <dialog ref={ref} aria-label="Compare verses" className="compare-dialog" onClose={()=>{setRefs(pair.length?pair.map(x=>x.reference):example);serial.current++;wait(false);warn('');edit(false)}}>
   <header><h2>Compare verses</h2><button type="button" aria-label="Close comparison" onClick={close}>×</button></header>
   <div className="parallel-scroll">
    {editing?<div className="reference-search" onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&e.target.tagName==='INPUT')lookup(e)}}>
     {refs.map((r,i)=><label key={i}>{i?'Second verse':'First verse'}
      <input value={r} maxLength={48} onChange={e=>{const value=e.target.value;setRefs(prev=>prev.map((x,j)=>i===j?value:x))}} required disabled={loading}/></label>)}
     {error&&<p role="alert">{error}</p>}
     <button type="button" className="try-refs" onClick={lookup} disabled={loading}>{loading?'Loading…':'Compare'}</button>
     <button type="button" onClick={()=>{if(!pair.length)return close();serial.current++;wait(false);edit(false);warn('')}}>Cancel</button>
    </div>:loading?<p role="status">Loading KJV text…</p>:<>
     <div className="parallel-text">
      {pair.map((x,i)=><section key={i}><h3>{x.reference} <small>KJV</small></h3><p>{x.text}</p></section>)}
     </div>
     <button className="replace-pair" type="button" onClick={()=>{setRefs(pair.map(x=>x.reference));edit(true)}}>Change verses</button>
    </>}
   </div>
   <div className="compare-draft">
    <label>Your question<textarea rows={2} value={draft} placeholder="What do you notice?" onChange={e=>setDraft(e.target.value)} maxLength={limit}/></label>
    <div>
     <button type="button" onClick={close}>Back to chat</button>
     {!editing&&extra&&<button type="button" disabled={proposed.length>limit} onClick={()=>{setDraft(proposed);close()}}>{draft.trim()?'Add references':'Draft question'} ↗</button>}
    </div>
   </div>
  </dialog>
 </div>
}
