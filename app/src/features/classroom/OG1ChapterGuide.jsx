import { lessonTitle } from '../../core/classroom/courseGuide.js';
import {useEffect,useRef,useState} from 'react';
import {OG1_JOURNEY_CHAPTERS} from './OG1JourneyMap';

export default function OG1ChapterGuide({expanded,onClose,chapterNumber,finish,taskTitle,next,guided=false,onBegin}) {
 const [selected,setSelected]=useState(null);
 const heading=useRef(null);
 const index=selected??Math.max(0,chapterNumber-1);
 const chapter=OG1_JOURNEY_CHAPTERS[index];
 useEffect(()=>{
  if(!expanded||guided)return;
  const previous=document.activeElement;
  heading.current?.focus({preventScroll:true});
  return ()=>previous?.isConnected&&previous.focus();
 },[expanded,guided]);
 if(!expanded)return null;
 if(guided)return <LessonContents {...{onClose,onBegin,chapterNumber,finish}}/>;
 return <section id="og2-chapter-guide" className="og2-chapter-guide" aria-labelledby="og2-guide-title">
  <header><div><span>ONE CONNECTED JOURNEY</span><h2 id="og2-guide-title" ref={heading} tabIndex={-1}>Five chapters. One unfolding story.</h2></div><button type="button" onClick={onClose}>Close chapter map</button></header>
  <p className="og2-guide-place"><strong>Your place · {taskTitle}</strong><span>Up next: {next}</span></p>
  <div className="og2-guide-chapters" role="group" aria-label="Explore each chapter’s focus">
   {OG1_JOURNEY_CHAPTERS.map((item,i)=><button type="button" key={item.id} aria-pressed={index===i} aria-controls="og2-chapter-focus" onClick={()=>setSelected(i)}>
    <span>{item.number}</span><strong>{item.title}</strong><small>{finish||chapterNumber>i+1?'Covered':chapterNumber===i+1?'You are here':'Ahead'}</small>
   </button>)}
  </div>
  <div id="og2-chapter-focus" className="og2-guide-focus" aria-live="polite"><span>{chapter.scripture}</span><h3>{chapter.question}</h3><p>{chapter.summary}</p></div>
  <footer><span>Explore the chapter focus here. Your saved place and assessment evidence stay unchanged.</span><button type="button" onClick={onClose}>Return to my lesson →</button></footer>
 </section>;
}

function LessonContents({onClose,onBegin,chapterNumber,finish}){
 const dialog=useRef(null);
 const [selected,select]=useState(Math.max(0,chapterNumber-1));
 const focus=OG1_JOURNEY_CHAPTERS[selected];
 useEffect(()=>{
  const pane=dialog.current;
  pane.showModal();
  return ()=>pane.close();
 },[]);
 return <dialog ref={dialog} className="guide-contents" aria-labelledby="guide-name" onCancel={onClose}
  onClick={e=>{if(e.target===e.currentTarget)onClose()}}>
  <div>
   <header><div><small>Lesson 1 · Five chapters</small><h2 id="guide-name">{lessonTitle({domainId:'OG.1'})}</h2></div>
    <button type="button" aria-label="Close chapter map" onClick={onClose}>×</button>
   </header>
   <ol>{OG1_JOURNEY_CHAPTERS.map((item,i)=><li key={item.id}>
    <button type="button" aria-current={chapterNumber===i+1?'step':undefined} aria-pressed={selected===i} aria-controls="guide-preview" onClick={()=>select(i)}>
     <span>{finish||chapterNumber>i+1?'✓':item.number}</span>{item.title}
     {chapterNumber===i+1&&<small>Current</small>}
    </button>
   </li>)}</ol>
   <div id="guide-preview" aria-live="polite"><small>{focus.scripture}</small><h3>{focus.question}</h3><p>{focus.summary}</p></div>
   <button className="ogp-action" type="button" onClick={onBegin||onClose}>{onBegin?'Begin Chapter 1 · The Shema':'Return to lesson'} →</button>
  </div>
 </dialog>;
}
