import LogRange from './LogRange.jsx';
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
  <h3>{total.booksDone} of 66 books finished</h3>
  <div className="log-split">
   {['ot','nt'].map(k=><div key={k}>{k==='ot'?'Old':'New'} Testament<strong>{total[k].read} <small>/ {total[k].total}</small></strong>
   <progress value={total[k].read} max={total[k].total} aria-label={k==='ot'?'Old Testament':'New Testament'}/></div>)}
  </div>
  <div className="log-search">
   <input aria-label="Find a book" type="search" placeholder="Find a book" value={filter} onChange={e=>setFilter(e.target.value)}/>
   <button aria-pressed={log} onClick={()=>setLog(!log)}>{log?'Done':'Edit log'}</button>
  </div>
  <p className="log-note">{log?'Tap a chapter to log it. Tap again to undo.':'Tap a chapter to read. Gold means completed.'}</p>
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

export default function ReadingTracker({reading,setReading,onOpen,location,tab,onTab,onChoose}){
 const [undo,setUndo]=useState(null);
 useEffect(()=>setUndo(null),[tab]);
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
 const pending=reading.pending;
 const c=pending||next;
 const last=location && label(location)===label(c);
 const resume=last&&!isRead(reading,c.book,c.chapter);
 const today=reading.days[dayKey(now)]||0;
 const assigned=plan && !plan.finished && plan.today.some(t=>!t.read);
 const planDone=plan && plan.done===plan.total;
 const dayDone=plan && !plan.finished && !assigned;
 const complete=total.read===total.total;
 const review=!pending && (dayDone || planDone || complete);
 const finishedHere=location && reading.markedOn?.[label(location)]===dayKey(now);
 const heading=pending?'Did you finish '+label(c)+'?':
  complete?'Bible complete':planDone?'Reading plan complete':dayDone?'Today’s reading is complete':
  assigned?'Today’s reading':resume?'Pick up where you left off':
  finishedHere?label(location)+' complete':today?count(today)+' read today':
  total.read?'Your next chapter':'Start with one chapter';
 const hint=pending?'Confirm to add this chapter to your progress.':
  complete?'You’ve read all 66 books.':planDone?plan.plan.title+' · '+count(plan.done)+' read':
  dayDone?'You’ve read all '+plan.today.length+' chapters for day '+plan.day+'.':
  assigned?plan.plan.title+' · Day '+plan.day+' · '+plan.today.filter(t=>t.read).length+' of '+plan.today.length+' read':
  resume&&location.verse?'Your place is saved at '+label(location)+':'+location.verse+'.':
  resume?'Finish this chapter and tap “Mark as read” to track it.':
  today?'Your progress is saved. Keep going whenever you’re ready.':
  'Tap “Mark as read” at the end to track your progress.';
 const week=Array.from({length:7},(_,i)=>shift(now,i-now.getDay()));
 const consecutive=streak(reading,now);
 const weekly=week.reduce((sum,d)=>sum+(reading.days[dayKey(d)]||0),0);
 function open(ch){
  onOpen(ch.book,ch.chapter,location&&label(location)===label(ch)?location.verse:null);
 }
 function change(name){setUndo(null);onTab(name)}
 return <section className="reading-log" aria-label="Bible reading tracker">
  {tab==='Calendar'?<Calendar reading={reading} now={now} onOpen={onOpen}/>:
   tab==='Books'?<BookMap {...{reading,setReading,onOpen,location,total}}/>:<>
    <div className="today-reading">
     <div className="today-date">Today · {dateLabel(now)}</div>
     <div aria-live="polite">
      <h2>{heading}</h2>
      <p>{hint}</p>
     </div>
     <div className="log-primary">
      <button type="button" className="today-start" onClick={()=>{
       if(pending){setReading(markRead(reading,c.book,c.chapter));setUndo(c)}
       else if(review)change('Books');
       else open(c);
      }}>
       <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
        <path d={pending||review?'M4 12l5 5L20 6':'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15'}/>
       </svg>
       <span>{pending?'Mark as read':review?'View my progress':(resume?'Continue ':'Read ')+label(c)}</span>
       <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12h18m-8-8 8 8-8 8"/></svg>
      </button>
     </div>
     {pending?<div className="today-options">
      <button onClick={()=>open(c)}>Keep reading</button>
      <button onClick={()=>setReading({...reading,pending:null})}>Dismiss</button>
     </div>:<button className="today-choose" onClick={onChoose}>Choose another chapter</button>}
     {undo&&<button className="log-link log-undo" onClick={()=>{setReading({...unmarkRead(reading,undo.book,undo.chapter),pending:undo});setUndo(null)}}>✓ {label(undo)} marked <span>Undo</span></button>}
    </div>
    <div className="today-week">
     <button className="today-calendar" aria-label={'Open calendar. '+count(weekly)+' this week.'} onClick={()=>change('Calendar')}>
      <span className="today-caption"><strong>This week</strong><span>Calendar ›</span></span>
      <span className="today-days">
       {week.map(d=>{
        const key=dayKey(d), value=reading.days[key]||0;
        return <span key={key} aria-current={key===dayKey(now)?'date':undefined}>
         {days[d.getDay()]}<b className={value?'logged':''} aria-label={dateLabel(d)+', '+count(value)}>{value?'✓':d.getDate()}</b>
        </span>
       })}
      </span>
      {weekly>0&&<span className="today-count">{count(weekly)} this week{consecutive>1?' · '+consecutive+' day streak':''}</span>}
      {!weekly&&consecutive>1&&<span className="today-count">{consecutive} day streak</span>}
     </button>
     <div className="today-elsewhere">
      <span>Read elsewhere?</span>
      <LogRange book={c.book} chapter={c.chapter} reading={reading} setReading={setReading} onChange={()=>setUndo(null)}/>
     </div>
    </div>
    {location&&(!last||review)&&!isRead(reading,location.book,location.chapter)&&<button className="log-link" onClick={()=>open(location)}>Last opened <span>{label(location)}{location.verse?':'+location.verse:''} →</span></button>}
    {!review&&<button className="log-link" onClick={()=>change('Books')}>Books &amp; progress <span>{total.read?fmt(total.read)+' / '+fmt(total.total)+' chapters':'All 66 books'} ›</span></button>}
    {plan?<section className="log-plan">
      <h3>{plan.plan.title}</h3>
      <p className="log-note">{plan.finished?'Schedule ended':'Day '+plan.day+' of '+plan.plan.days} · {plan.done} of {plan.total} chapters read</p>
      <div className="log-today">{plan.today.map(t=><button key={label(t)} className={t.read?'logged':''} onClick={()=>open(t)}>{t.read?'✓ ':''}{label(t)}</button>)}</div>
      {plan.behind>0&&<p className="log-note">{count(plan.behind)} left from earlier days</p>}
      <button className="log-link" onClick={()=>setReading(stopPlan(reading))}>Stop this plan</button>
    </section>:<details className="log-plans"><summary>Choose a reading plan</summary>
     {READING_PLANS.map(p=><button className="log-link" key={p.id} onClick={()=>{setReading(startPlan(reading,p.id));window.scrollTo(0,0)}}>
      <div>{p.title}<small>{p.blurb}</small></div><span>Start</span></button>)}
    </details>}
   </>}
 </section>;
}
