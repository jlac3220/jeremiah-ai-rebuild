import { useEffect, useState } from 'react';
import { BIBLE_BOOKS as books } from '../../core/bible/bibleCatalog';
import { READING_PLANS, dayKey, totals, streak, planSequence, planToday, startPlan, stopPlan, isRead, markRead, unmarkRead } from '../../core/bible/bibleReading';
import './ReadingTracker.css';

const sequence = planSequence(READING_PLANS[0], books);
const label = c => c.book + ' ' + c.chapter;
const fmt = n => n.toLocaleString('en-US');
const days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const dateLabel = d => d.toLocaleDateString('en-US',{month:'long',day:'numeric'});
const dayCount = n => n + (n===1?' reading day':' reading days');
const count = n => n + (n===1?' chapter':' chapters');
const shift = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate()+n,12);

export function nextReading(reading, location, plan) {
 const unread = c => !isRead(reading,c.book,c.chapter);
 const inPlan = plan?.today.find(unread);
 if (inPlan) return inPlan;
 const pool = plan ? planSequence(plan.plan,books) : sequence;
 if (plan) return pool.find(unread) || sequence.find(unread) || sequence[0];
 const last = location && pool.findIndex(c => c.book===location.book && c.chapter===location.chapter);
 const from = Math.max(0,last??0);
 return pool.slice(from).find(unread) || pool.find(unread) || sequence[0];
}

function Dial({total}) {
 const ratio=total.read/total.total;
 return <div className="log-dial">
  <svg aria-hidden="true" viewBox="0 0 208 208">
   <defs><linearGradient id="gilt" x2="0" y2="1"><stop stopColor="#fff0b9"/><stop offset="1" stopColor="#bc7521"/></linearGradient></defs>
   <circle cx="104" cy="104" r="94" fill="none" stroke="url(#gilt)" strokeWidth="9" pathLength="360" strokeDasharray="1 3"/>
   <circle cx="104" cy="104" r="79" fill="none" stroke="#346957" strokeWidth="8"/>
   {ratio>0&&<circle cx="104" cy="104" r="79" fill="none" stroke="#ffce66" strokeWidth="8" strokeLinecap="round" transform="rotate(-90 104 104)" pathLength="1000" strokeDasharray={ratio*1000+' 1000'}/>}
   <path fill="#ffdf94" d="M98 3h12l-6 13z"/>
  </svg>
  <div><span>Chapters</span><strong className={total.read>=100?'wide':undefined}>{fmt(total.read)}</strong><small>of {fmt(total.total)}</small></div>
 </div>;
}

function Calendar({reading,now,onOpen}){
 const [selected,select]=useState(now);
 const y=selected.getFullYear(), m=selected.getMonth();
 const first=new Date(y,m,1,12), size=new Date(y,m+1,0).getDate();
 const dates=Array.from({length:size},(_,i)=>shift(first,i));
 const values=dates.map(d=>reading.days[dayKey(d)]||0);
 const chosen=dayKey(selected);
 const names=sequence.filter(c=>reading.markedOn?.[label(c)]===chosen);
 const n=reading.days[chosen]||0;
 return <>
  <div className="log-month">
   <button aria-label="Previous month" onClick={()=>select(new Date(y,m-1,1,12))}>‹</button>
   <h2>{first.toLocaleDateString('en-US',{month:'long',year:'numeric'})}</h2>
   <button aria-label="Next month" disabled={dayKey(new Date(y,m+1,1))>dayKey(now)} onClick={()=>select(new Date(y,m+1,1,12))}>›</button>
  </div>
  <p className="log-note">{dayCount(values.filter(Boolean).length)} · {count(values.reduce((a,b)=>a+b,0))} marked</p>
  <div className="log-calendar">
   {days.map(d=><span key={d}>{d}</span>)}
   {dates.map((d,i)=><button key={i} style={{gridColumnStart:i?undefined:first.getDay()+1}}
    className={values[i]?'logged':''} disabled={dayKey(d)>dayKey(now)} aria-pressed={dayKey(d)===chosen}
    aria-label={dateLabel(d)+', '+count(values[i])} onClick={()=>select(d)}>{i+1}</button>)}
  </div>
  <h3>{dateLabel(selected)} · {count(n)}</h3>
  {!n&&<p className="log-note">No chapters marked on this day.</p>}
  {names.map(c=><button className="log-link" key={label(c)} onClick={()=>onOpen(c.book,c.chapter)}>{label(c)} <span>Read again →</span></button>)}
  {n>names.length&&<p className="log-note">Earlier records include totals only.</p>}
 </>;
}

function BookMap({reading,setReading,onOpen,location,total}){
 const [filter,setFilter]=useState('');
 const [log,setLog]=useState(false);
 const [book,setBook]=useState(location?.book||'Genesis');
 const results=books.filter(b=>b.name.toLowerCase().includes(filter.trim().toLowerCase()));
 const current=results.length===1?results[0].name:book;
 return <>
  <div className="log-split">
   {['ot','nt'].map(k=><div key={k}>{k==='ot'?'Old':'New'} Testament<strong>{total[k].read} <small>/ {total[k].total}</small></strong>
   <progress value={total[k].read} max={total[k].total} aria-label={k==='ot'?'Old Testament':'New Testament'}/></div>)}
  </div>
  <div className="log-search">
   <input aria-label="Find a book" type="search" placeholder="Find a book" value={filter} onChange={e=>setFilter(e.target.value)}/>
   {['Read','Log'].map(t=><button key={t} aria-pressed={log===(t==='Log')} onClick={()=>setLog(t==='Log')}>{t}</button>)}
  </div>
  <p className="log-note">{log?'Tap a chapter to mark it read. Tap again to undo.':'Tap a chapter to read it. Gold means completed.'}</p>
  {!results.length&&<p>No matching book.</p>}
  {results.map(b=>{
   const active=current===b.name;
   const done=reading.read[b.name]?.length||0;
   return <div className="log-book" key={b.name}>
    <button className="log-link" aria-expanded={active} onClick={()=>{if(results.length===1)setFilter('');setBook(active?'':b.name)}}>
     {b.name}<span>{done===b.chapters?'✓ ':''}{done} / {b.chapters} {active?'−':'+'}</span>
    </button>
    {active&&<div className="log-chapters">
     {Array.from({length:b.chapters},(_,i)=>i+1).map(ch=>{
      const yes=isRead(reading,b.name,ch);
      return <button key={ch} className={yes?'logged':''} aria-pressed={log?yes:undefined}
       aria-label={(log?(yes?'Undo ':'Mark as read '):'Read ')+b.name+' '+ch+(yes?', completed':'')}
       onClick={()=>log?setReading((yes?unmarkRead:markRead)(reading,b.name,ch)):onOpen(b.name,ch)}>{ch}</button>
     })}
    </div>}
   </div>
  })}
 </>;
}

export default function ReadingTracker({reading,setReading,onOpen,location}){
 const [tab,setTab]=useState('Today');
 const [undo,setUndo]=useState(null);
 const [now,setNow]=useState(()=>new Date());
 useEffect(()=>{
  const sync=()=>setNow(new Date());
  const timer=setInterval(sync,60000);
  document.addEventListener('visibilitychange',sync);
  return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',sync)};
 },[]);
 const total=totals(reading,books);
 const plan=planToday(reading,books,now);
 const next=nextReading(reading,location,plan);
 const last=location && label(location)===label(next);
 const pending=reading.pending;
 const c=pending||next;
 const week=Array.from({length:7},(_,i)=>shift(now,i-now.getDay()));
 const activeDays=week.filter(d=>reading.days[dayKey(d)]).length;
 function open(ch){
  onOpen(ch.book,ch.chapter,location&&label(location)===label(ch)?location.verse:null);
 }
 function change(name){setTab(name);setUndo(null);window.scrollTo(0,0)}
 return <section className="reading-log" aria-label="Bible reading tracker">
  <nav className="log-tabs" aria-label="Reading tracker">
   {['Today','Books','Calendar'].map(t=><button key={t} aria-pressed={t===tab} onClick={()=>change(t)}>{t}</button>)}
  </nav>
  {tab==='Calendar'?<Calendar reading={reading} now={now} onOpen={onOpen}/>:
   tab==='Books'?<BookMap {...{reading,setReading,onOpen,location,total}}/>:<>
    <div className="log-stats">
     <button onClick={()=>change('Calendar')}><strong>{streak(reading,now)}</strong>Day streak</button>
     <Dial total={total}/>
     <button onClick={()=>change('Books')}><strong>{total.booksDone}<small>/66</small></strong>Books read</button>
    </div>
    <button className="log-week" aria-label={dayCount(activeDays)+' this week. Open calendar'} onClick={()=>change('Calendar')}>
     {week.map(d=><span key={dayKey(d)} aria-current={dayKey(d)===dayKey(now)?'date':undefined}>
      {days[d.getDay()]}<b className={reading.days[dayKey(d)]?'logged':''}>{reading.days[dayKey(d)]?'✓':d.getDate()}</b>
     </span>)}
    </button>
    {plan&&!plan.finished&&<div className="log-assignment">
     <span>{plan.plan.title} · Day {plan.day}</span>
     <strong>{plan.today.every(t=>t.read)?'✓ Today complete':plan.today.filter(t=>t.read).length+' / '+plan.today.length+' today'}</strong>
    </div>}
    <div className="log-primary">
     <button className="log-read" onClick={()=>open(c)}>
      <span><small>{pending?'Did you finish?':last&&!isRead(reading,c.book,c.chapter)?'Continue reading':plan?.today.some(t=>label(t)===label(c))?'Today’s reading':total.read===total.total?'Read again':total.read?'Up next':'Start reading'}</small>
      <strong>{label(c)}{last&&location.verse&&!pending?':'+location.verse:''}</strong></span>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 12h18m-8-8 8 8-8 8"/></svg>
     </button>
     {!isRead(reading,c.book,c.chapter)&&<button className="log-mark" aria-label={'Mark as read '+label(c)}
      onClick={()=>{setReading(markRead(reading,c.book,c.chapter));setUndo(c)}}>
      <span aria-hidden="true">✓</span>Mark as read
     </button>}
    </div>
    <div aria-live="polite">
     {undo&&<button className="log-link log-undo" onClick={()=>{setReading(unmarkRead(reading,undo.book,undo.chapter));setUndo(null)}}>✓ {label(undo)} marked <span>Undo</span></button>}
    </div>
    {pending&&<button className="log-link" onClick={()=>setReading({...reading,pending:null})}>Not yet <span>Dismiss</span></button>}
    {location&&label(location)!==label(c)&&<button className="log-link" onClick={()=>open(location)}>Last opened <span>{label(location)}{location.verse?':'+location.verse:''} →</span></button>}
    <button className="log-link" onClick={()=>change('Books')}>Choose a chapter <span>All 66 books →</span></button>
    {plan?<section className="log-plan">
      <h3>{plan.plan.title}</h3>
      <p className="log-note">{plan.finished?'Schedule ended':'Day '+plan.day+' of '+plan.plan.days} · {plan.done} of {plan.total} chapters read</p>
      <div className="log-today">{plan.today.map(t=><button key={label(t)} className={t.read?'logged':''} onClick={()=>open(t)}>{t.read?'✓ ':''}{label(t)}</button>)}</div>
      {plan.behind>0&&<p className="log-note">{count(plan.behind)} left from earlier days</p>}
      <button className="log-link" onClick={()=>setReading(stopPlan(reading))}>Stop this plan</button>
    </section>:<details className="log-plans"><summary>Choose a reading plan</summary>
     {READING_PLANS.map(p=><button className="log-link" key={p.id} onClick={()=>setReading(startPlan(reading,p.id))}>
      <div>{p.title}<small>{p.blurb}</small></div><span>Start</span></button>)}
    </details>}
   </>}
 </section>;
}
