import Limit from './Limit.jsx';
import {useCallback,useEffect,useState} from 'react';
import {listNotes} from '../notes/notesStore.js';
import {problem,sameLink} from './extractJob.js';
import {allGoing,clearAll,estimate,getAll,goAll,money,onAll,pauseAll,PRICE,startAll} from './searchAll.js';
// How it is getting on, wherever he is on this page.
export function AllProgress({reload,onConfirm}){
 const [q,setQ]=useState(null),[on,setOn]=useState(allGoing),[now,setNow]=useState(null),[secs,setSecs]=useState(0);
 const look=useCallback(()=>{void getAll().then(x=>{setQ(x);setOn(allGoing());});},[]);
 useEffect(()=>{look();return onAll(()=>{look();void reload();});},[look,reload]);
 // What it is doing this moment, so a long episode never looks stuck.
 const first=q?.left?.[0],mark=first?first.id||first.audio||first.link:'';
 useEffect(()=>{
  if(!on||!mark)return undefined;
  const began=Date.now(),peek=()=>{setSecs(Math.round((Date.now()-began)/1000));void listNotes().then(l=>setNow(l.find(n=>n.folder==='Links'&&(first.id?n.id===first.id:first.audio?n.audio===first.audio:sameLink(n.link,first.link)))||null)).catch(()=>{});};
  peek();const t=setInterval(peek,2000);return()=>clearInterval(t);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[on,mark]);
 if(!q||q.cleared)return null;
 const mine=now&&(first?.id?now.id===first.id:first?.audio?now.audio===first.audio:true)?now:null,heard=mine?mine.texts.filter(t=>typeof t==='string').length:0,sound=mine?.kind==='audio';
 const step=!mine?'Opening it':sound&&!mine.parts?'Listening to the first part':sound&&heard<mine.parts?`Listening: ${heard} of ${mine.parts} parts heard`:'Writing the points';
 const part=!mine?0:sound?mine.parts?heard/(mine.parts+1):0:0.5,clock=`${Math.floor(secs/60)}:${String(secs%60).padStart(2,'0')}`;
 const done=q.total-q.left.length,got=done-q.skipped.length;
 return <section className="ex-show ex-all" role="status"><h2>{q.title}</h2>
  <p>{q.left.length?`${done} of ${q.total} done.`:`Finished. Points from ${got} of ${q.total}.`}{on&&q.left[0]?` Now: ${q.left[0].title}`:''}</p>
  {q.left.length>0&&<progress max={q.total} value={done+(on?part:0)}/>}
  {on&&q.left.length>0&&<div className="ex-step"><p><strong>{step}</strong><span>{clock}</span></p><progress max={1} value={part||undefined}/></div>}
  {on?<p>{q.why==='gate_limit'?problem(q.why):'Keep the app open. If you leave, it picks up where it stopped.'}</p>:q.left.length>0&&<p>{q.why?problem(q.why):'Paused. Your place is saved.'}</p>}
  {!on&&q.why==='budget'&&<Limit/>}
  {q.skipped.length>0&&<details className="nt-words"><summary>{q.skipped.length} couldn’t be read</summary><ul>{q.skipped.map((s,i)=><li key={i}><strong>{s.title}</strong><br/>{problem(s.why)}</li>)}</ul></details>}
  <div className="ac-row">{on?<button type="button" onClick={pauseAll}>Pause after this one</button>:<>{q.left.length>0&&<button type="button" onClick={()=>{if(q.why==='owner-only')void onConfirm().then(ok=>{if(ok)void goAll();});else void goAll();}}>Keep going</button>}<button type="button" onClick={()=>void clearAll()}>{q.left.length?'Stop for good':'Clear this'}</button></>}</div>
 </section>;
}
// How many, and what that costs, before anything starts.
export function ChooseAll({title,things,show,note,again=false,onStarted,onClose}){
 const sizes=[...[10,25,50,100].filter(n=>n<things.length),things.length],[many,setMany]=useState(sizes[0]),[busy,setBusy]=useState(false);
 const pick=things.slice(0,many),e=estimate(pick),tube=e.tubeHours>0;
 if(!things.length)return <section className="ex-show ex-all"><h2>{title}</h2><p>You already have points from all of these.</p><div className="ac-row"><button type="button" onClick={onClose}>Close</button></div></section>;
 return <section className="ex-show ex-all"><h2>{title}</h2>{note&&<p>{note}</p>}
  <div role="radiogroup" aria-label="How many" className="ex-sizes">{sizes.map((n,i)=>{const c=estimate(things.slice(0,n));return <label key={n}><input type="radio" name="ex-many" checked={many===n} onChange={()=>setMany(n)}/><span>{i===sizes.length-1?`All ${n}`:show?`Newest ${n}`:`First ${n}`}</span><b>about {money(c.low)}</b></label>;})}</div>
  <p>About {money(e.low)}, and most likely under {money(e.most)}. It’s an estimate, not a bill.{e.guessed?` ${e.guessed===pick.length?'The site doesn’t say how long they are':`${e.guessed} don’t say how long they are`}, so I’m guessing an hour each.`:''}</p>
  {tube&&<p>Google listens for free, up to about {PRICE.googleHours} hours of video a day. This is about {Math.max(1,Math.round(e.tubeHours))}.</p>}
  {e.overMonth?<p>This is more than the ${PRICE.monthCap} a month the app lets itself spend here. It will stop at that and wait.</p>:e.days>1&&<p>It stops at each day’s limit, so this takes about {e.days} days. Open the app each day and tap Keep going.</p>}
  <button type="button" className="nt-gold" disabled={busy||allGoing()} onClick={()=>{setBusy(true);void startAll({title:show?.title||title,show,entries:pick,again}).catch(()=>{});onStarted(pick);}}>{allGoing()?'One search is already going':`Start, about ${money(e.low)}`}</button>
  <div className="ac-row"><button type="button" onClick={onClose}>Not now</button></div></section>;
}
