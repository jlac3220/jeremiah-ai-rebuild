import {useState} from 'react';
import {learnedCount} from '../../core/practice/myVerses.js';

// What the learner has so far. Gold means it has been said from memory, the
// same idea as the gold chapters on the Bible page. The dots are the three
// separate days a verse is checked on.
const SHOWN=6;
export default function MyVerses({rows,other=false,onOpen}){
 const [all,setAll]=useState(false);
 const learned=learnedCount(rows);
 return <section className="my-verses" aria-labelledby="my-verses-title">
  <div className="my-verses-head"><h2 id="my-verses-title">{other?'My other verses':'My verses'}</h2>{rows.length>0&&<span>{learned} learned</span>}</div>
  {!rows.length?<p>{other?'Any other verse you learn shows up here.':'Say a verse from memory and it turns gold here.'}</p>:<>
   <ul className="verse-tiles">{(all?rows:rows.slice(0,SHOWN)).map(r=><li key={r.key}>
    <button type="button" className={'is-'+r.status} onClick={()=>onOpen(r)}
     aria-label={`${r.item.reference}. ${r.line}.${r.status==='learning'?' Keep learning.':` Said from memory on ${r.checks} of 3 days.`}`}>
     <strong>{r.item.reference}</strong><small>{r.line}</small>
     {r.status!=='learning'&&<span className="verse-dots" aria-hidden="true">{[0,1,2].map(i=><i key={i} className={i<r.checks?'on':''}/>)}</span>}
    </button></li>)}</ul>
   {rows.length>SHOWN&&<button type="button" className="recall-link" onClick={()=>setAll(!all)}>{all?'Show fewer':`Show all ${rows.length}`}</button>}
   <p className="my-verses-key">Gold means you’ve said it from memory. Say it on three different days to master it.</p>
  </>}
 </section>;
}
