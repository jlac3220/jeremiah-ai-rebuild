import {useCallback,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {OG1_TEACH as T,slideName,teachSlides} from '../../data/teach/og1.js';
import {ownerHere} from '../live/ownerPasskeyClient.js';
import '../profile/ProfilePage.css';
import '../notes/NotesPage.css';
import '../live/AnswerCheck.css';
import './TeachPage.css';

// Teach this lesson (owner, Jan 2 2027): what a teacher needs for one lesson.
// Only the owner sees it while it is being tried out.
const SLIDES=teachSlides(T);
// Where the person stands in each picture, so the words never cover a face.
const FACE={'og1/og1-moses-shema':'14% 50%','og1/og1-isaiah-declaration':'62% 50%','og1/og1-jesus-scribe':'34% 50%','og1/og1-paul-writing':'50% 50%','discovery/philip-father':'45% 50%'};
const at=p=>FACE[p]?{objectPosition:FACE[p]}:undefined;
const art=p=>'/images/'+p+'.webp';
const Quote=({v})=><blockquote><p>{'“'+v.text+'”'}</p><cite>{v.ref}</cite></blockquote>;

function Slide({s}){
 const beside=s.type==='points'&&s.pic,full=s.pic&&!beside;
 return <div className={`ts ts-${s.type}${beside?' has-side':''}${full?' has-full':''}`}>
  {full&&<img className="ts-full" src={art(s.pic)} style={at(s.pic)} alt=""/>}
  {beside&&<img className="ts-side" src={art(s.pic)} style={at(s.pic)} alt=""/>}
  <div className="ts-body">
   {s.title&&<h2>{s.title}</h2>}
   {s.sub&&<p className="ts-sub">{s.sub}</p>}
   {s.points&&<ul>{s.points.map(p=><li key={p}>{p}</li>)}</ul>}
   {s.verse&&<Quote v={s.verse}/>}
   {s.verses&&<div className="ts-list">{s.verses.map(x=><Quote key={x.ref+x.text} v={x}/>)}</div>}
   {s.cols&&<div className="ts-cols">{s.cols.map(c=><section key={c.head}><h3>{c.head}</h3>{c.verse&&(c.verse.ref===c.head?<p className="ts-q">{'“'+c.verse.text+'”'}</p>:<Quote v={c.verse}/>)}{c.ref&&<cite>{c.ref}</cite>}{c.text&&<p>{c.text}</p>}</section>)}</div>}
   {s.recall&&<><p className="ts-recall">{s.recall.map(l=><span key={l}>{l}</span>)}</p><cite>{s.ref}</cite></>}
   {s.foot&&<p className="ts-foot">{s.foot}</p>}
  </div>
 </div>;
}

function Show({from,onClose}){
 const [i,setI]=useState(from),box=useRef(null),touch=useRef(null);
 const go=useCallback(d=>setI(n=>Math.min(SLIDES.length-1,Math.max(0,n+d))),[]);
 useEffect(()=>{
  const el=box.current;el?.focus();
  const key=e=>{
   if(['ArrowRight','ArrowDown','PageDown',' '].includes(e.key)){if(e.key===' '&&e.target.closest?.('button'))return;e.preventDefault();go(1);}
   else if(['ArrowLeft','ArrowUp','PageUp'].includes(e.key)){e.preventDefault();go(-1);}
   else if(e.key==='Escape')onClose(i);
  };
  window.addEventListener('keydown',key);
  return()=>window.removeEventListener('keydown',key);
 },[go,onClose,i]);
 useEffect(()=>{const had=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=had;};},[]);
 useEffect(()=>{const n=SLIDES[i+1]?.pic;if(n)new Image().src=art(n);},[i]);
 // Outside the page, so the page's own text sizes and colors don't reach the slides.
 return createPortal(<div className="tp-show" ref={box} role="dialog" aria-modal="true" aria-label="Slides" tabIndex={-1}
   onTouchStart={e=>{touch.current=e.touches[0].clientX;}} onTouchEnd={e=>{const d=e.changedTouches[0].clientX-(touch.current??0);if(Math.abs(d)>50)go(d<0?1:-1);}}>
  <div className="tp-stage" aria-live="polite"><Slide key={i} s={SLIDES[i]}/></div>
  <div className="tp-bar"><button type="button" onClick={()=>onClose(i)}>Done</button>
   <span>{i+1} of {SLIDES.length}</span>
   <button type="button" disabled={i===0} onClick={()=>go(-1)} aria-label="Slide before">‹</button><button type="button" disabled={i===SLIDES.length-1} onClick={()=>go(1)} aria-label="Next slide">›</button></div>
 </div>,document.body);
}

function Guide({onSlide}){
 return <><h2>Teacher’s guide</h2><p>{T.time}</p>
  <h3>By the end they will be able to</h3><ul className="tp-dots">{T.goals.map(g=><li key={g}>{g}</li>)}</ul>
  <h3>Before class</h3><ul className="tp-dots">{T.before.map(g=><li key={g}>{g}</li>)}</ul>
  {T.parts.map(p=><section className="tp-part" key={p.name}><h3 className="tp-part-name">{p.name}{p.standard&&<small>{p.standard}</small>}</h3>
   {SLIDES.filter(s=>s.part===p.name).map(s=><article key={s.n} id={'slide-'+s.n}>
    <button type="button" className="tp-jump" onClick={()=>onSlide(s.n-1)}><b>{s.n}</b>{slideName(s)}</button>
    {s.say&&<p>{s.say}</p>}
    {s.objection&&<><p><strong>Someone may say: </strong>{s.objection}</p><p><strong>You can answer: </strong>{s.answer}</p></>}
    {s.ask&&<p><strong>Ask: </strong>{s.ask}</p>}
    {s.listen&&<p><strong>{s.ask?'Listen for: ':''}</strong>{s.listen}</p>}
   </article>)}</section>)}
 </>;
}

function Handout({answers}){
 const h=T.handout;
 return <><h2>{T.title}</h2><p>{T.subtitle}</p>
  <h3>Fill it in as we go</h3><ol>{h.fill.map(([q,a])=><li key={q}>{q}{answers&&<em className="tp-key">{a}</em>}</li>)}</ol>
  <h3>Verses to keep</h3>{h.verses.map(x=><Quote key={x.ref} v={x}/>)}
  <h3>This week</h3><ul className="tp-dots">{h.week.map(w=><li key={w}>{w}</li>)}</ul></>;
}

function Quiz({answers}){
 return <><h2>{T.title}: quiz</h2><p className="tp-name">Name</p>
  <ol>{T.quiz.map(x=><li key={x.q}><strong>{x.q}</strong><ol className="tp-choices">{x.a.map((a,i)=><li key={a} className={answers&&i===x.ok?'is-right':''}>{a}{answers&&i===x.ok&&<span className="sr-only"> (right answer)</span>}</li>)}</ol>{answers&&<p className="tp-key">{x.why}</p>}</li>)}
   {T.written.map(x=><li key={x.q}><strong>{x.q}</strong>{answers?<p className="tp-key">Look for: {x.look}</p>:<div className="tp-lines" aria-hidden="true"><i/><i/><i/></div>}</li>)}</ol></>;
}

const ROWS=[['slides','Slides',`${SLIDES.length} slides, full screen`],['guide','Teacher’s guide','What to say, what to ask, and how to answer'],['handout','Student handout','Verses and blanks to fill in'],['quiz','Quiz',`${T.quiz.length+T.written.length} questions, with an answer key`]];
export default function TeachPage({onBack}){
 const [view,setView]=useState(''),[from,setFrom]=useState(null),[answers,setAnswers]=useState(false);
 const open=id=>{if(id==='slides'){setFrom(0);return;}setAnswers(false);setView(id);window.scrollTo(0,0);};
 const close=useCallback(()=>setFrom(null),[]);
 return <div className="ld-page ld-nav-page pf-page nt-page tp-page"><div className="ld-content">
  <header className="ld-header page-bar"><h1 className="page-bar-title">Teach this lesson</h1></header>
  <div className="ac-body">
   <button type="button" className="nt-back" onClick={()=>view?setView(''):onBack()}>‹ {view?T.title:'Admin'}</button>
   {!ownerHere()?<p>This page is for teachers. It isn’t open yet.</p>
   :!view?<><h2>{T.title}</h2><p>{T.subtitle}. {T.time}</p>
     <ul className="tp-rows">{ROWS.map(([id,name,line])=><li key={id}><button type="button" onClick={()=>open(id)}><strong>{name}</strong><small>{line}</small><span aria-hidden="true">›</span></button></li>)}</ul>
     <p className="tp-tip">Put the slides on the big screen and keep the guide open on your phone. The slide numbers match.</p></>
   :<><div className="ac-row tp-tools"><button type="button" onClick={()=>window.print()}>Print or save as PDF</button>{view!=='guide'&&<button type="button" aria-pressed={answers} onClick={()=>setAnswers(a=>!a)}>{answers?'Hide answers':'Show answers'}</button>}</div>
     <div className={`tp-sheet tp-${view}`}>{view==='guide'?<Guide onSlide={setFrom}/>:view==='handout'?<Handout answers={answers}/>:<Quiz answers={answers}/>}</div></>}
  </div></div>
  {from!==null&&<Show from={from} onClose={close}/>}
 </div>;
}
