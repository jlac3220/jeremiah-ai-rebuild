import {useRef,useState} from 'react';
import {CHAPTERS,CONTENT} from '../../core/classroom/spokenLesson.js';
import {KEEP,chapterStudy} from '../../core/classroom/chapterStudy.js';
import {chaptersDone,knownVerses,studied} from '../../core/practice/lessonLink.js';
import {openAppPlace,parseGoTo} from './liveNavigation.js';

// What to study: what they have, what to go over, and the verse to learn. One chapter at
// a time, newest first.
const local=()=>{try{return window.localStorage;}catch{return null;}};
const go=(target,reference)=>void openAppPlace(parseGoTo({target,reference}));
const first=r=>r.replace(/[-\u2013].*$/,'');
function Questions({title,items,why}){
 return items.length>0&&<><h3>{title}</h3><ul>{items.map(q=><li key={q.id}><strong>{q.title}</strong><p>{q.ask}</p>{why&&q.why&&<p className="is-why">{q.why}</p>}
  {q.verses.length>0&&<div className="aloud-verses">{q.verses.map(v=><button key={v} type="button" onClick={()=>go('read_bible',first(v))}>Read {v}</button>)}</div>}</li>)}</ul></>;
}
// className and children: how its button looks where it is not the lesson's own.
export default function LessonStudy({state:now,className='is-study',children='What to study'}){
 const state=studied(now),sheet=useRef(null),last=chaptersDone(state);const [pick,setPick]=useState(0);
 if(last<1)return null;
 const n=pick&&pick<=last?pick:last,next=n===last?CONTENT.lessonChapters[n]:null,ahead=KEEP[n],s=chapterStudy(state,n,{knows:knownVerses(local())});
 const open=()=>{setPick(0);sheet.current?.showModal();};
 return <><button type="button" className={className} onClick={open}>{children}</button>
  <dialog ref={sheet} className="jeremiah-sheet aloud-talks aloud-study" aria-labelledby="aloud-study-title" onClick={e=>{if(e.target===sheet.current)sheet.current.close();}}><div className="ember-inside">
   <div className="ember-line"><h2 id="aloud-study-title">What to study</h2><button type="button" aria-label="Close" onClick={()=>sheet.current?.close()}>×</button></div>
   {last>1&&<div className="aloud-pick" role="group" aria-label="Chapter">{Array.from({length:last},(_,i)=><button key={i} type="button" aria-pressed={n===i+1} aria-label={`Chapter ${i+1}, ${CHAPTERS[i+1]}`} onClick={()=>setPick(i+1)}>{i+1}</button>)}</div>}
   <p><strong>Review of chapter {n}: {s.title}</strong></p>
   {state!==now&&<p>From the last time you went through it.</p>}
   <h3>{s.keep.known?'Keep saying this verse':'Learn this verse by heart'}</h3>
   <blockquote>{s.keep.kjv}<cite>{s.keep.reference}</cite></blockquote>
   <div className="aloud-acts"><button type="button" onClick={()=>go('passage',s.keep.reference)}>Practice it</button></div>
   <Questions title="You got this with help" items={s.helped} why/>
   <Questions title="Go over again" items={s.again} why/>
   <Questions title="More to think about" items={s.open}/>
   {s.good.length>0&&<><h3>You have this</h3><ul>{s.good.map(q=><li key={q.id}>{q.title}</li>)}</ul></>}
   {next&&<><h3>Coming up next</h3><p><strong>Chapter {n+1}: {next.title}</strong><br/>{next.question}</p>
    <div className="aloud-verses"><button type="button" onClick={()=>go('read_bible',ahead)}>Read ahead: {ahead}</button></div></>}
  </div></dialog></>;
}
