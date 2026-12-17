import {useContext,useRef} from 'react';
import {FamilyContext} from '../../account/FamilyContext.js';
import {loadLedger,masteredEntries} from '../../core/practice/masteryEvidence.js';
import ProfileMark from '../../account/ProfileMark.jsx';
import {learnerStorage} from '../../account/learnerStorage.js';
import { BrandFlame } from '../../shared/brand/BrandLogo';
import { ROUTES } from '../../app/routes';
import { CLASSROOM_ENTRY_INTENTS, setClassroomEntryIntent } from '../../core/classroom/classroomEntryIntent';
import { setActiveClassroomStandardId, setActiveClassroomSessionPreset } from '../../core/classroom/classroomSessionData';
import { getLearningDashboard } from '../../core/classroom/learningDashboard';
import { loadProgress } from '../../core/practice/spacedRepetition';
import { summarize, practiceStreak } from '../../core/practice/practiceHome';
import { PRACTICE_NAV_ID } from '../../shared/layout/navItems';
import { practiceEnabled } from '../practice/practiceRoute';
import { readActivity, askResume } from '../../core/lastActivity';
const BIBLE_LAST_KEY = 'jeremiah-bible-reader-last';
const store = () => { try { return learnerStorage(); } catch { return null; } };

function readJson(key) { try { return JSON.parse(store()?.getItem(key)||'null'); } catch { return null; } }

export default function HomePage({onNavigate}) {
 const data=getLearningDashboard();
 const active=data.active;
 const withPractice=practiceEnabled();
 const practice=withPractice?summarize(loadProgress(store())):null;
 const due=practice?.due.length||0;
 const streak=withPractice?practiceStreak(store()):0;
 const lastRead=readJson(BIBLE_LAST_KEY);
 const last=readActivity();
 const choices=useRef(null);

 function openLesson() {
  if (!active) {onNavigate(ROUTES.CLASSROOM);return;}
  setClassroomEntryIntent(active.started?CLASSROOM_ENTRY_INTENTS.RESUME:CLASSROOM_ENTRY_INTENTS.DIRECT);
  setActiveClassroomStandardId(active.content.standardId);
  setActiveClassroomSessionPreset(active.preset);
  onNavigate(ROUTES.CLASSROOM_LESSON);
 }
 function openLast(a){
  if(a.kind==='lesson')return openLesson();
  if(a.kind==='bible')return onNavigate(ROUTES.BIBLE_SUPPORT);
  if(a.kind==='practice'){if(a.key)askResume(a.key);return onNavigate(PRACTICE_NAV_ID);}
  if(a.kind==='ask')return onNavigate(ROUTES.ASK_JEREMIAH);
 }
 const family=useContext(FamilyContext);
 const name=family?.active?.name?.trim().split(/\s+/)[0];
 const hour=new Date().getHours();
 const greeting=hour<12?'Good morning':hour<18?'Good afternoon':'Good evening';
 const mastered=masteredEntries(loadLedger(store())).length;
 const shema=active?.content.standardId==='OG.1.LESSON.18';
 const chapter=active?.content.lessonChapters?.find(c=>c.standardId===active.move?.standardIds?.[0]);
 const title=shema?(chapter?.title||'The Shema'):active?.content.standardTitle||'Choose a lesson';
 const percent=active?.percent||0;
 const recent=['lesson','ask','bible',...(withPractice?['practice']:[])].includes(last?.kind)?last:null;
 const resume=recent||(active?.started?{kind:'lesson'}:lastRead?.book?{kind:'bible'}:null);
 const detail={
  lesson:title+' · '+percent+'%',
  ask:'Ask Jeremiah',
  practice:recent?.label||'Scripture practice',
  bible:recent?.label||(lastRead?.book?lastRead.book+' '+lastRead.chapter:'Bible')
 };
 function begin(){
  if(resume)return openLast(resume);
  choices.current?.focus({preventScroll:true});
  choices.current?.scrollIntoView({block:'center',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 }
 const tiles=[
  ['ask','Ask Jeremiah','Talk through a Bible question.',ROUTES.ASK_JEREMIAH],
  ['lesson','Lessons','Learn what you believe and why.',ROUTES.CLASSROOM],
  ...(withPractice?[['heart','Practice','Recite Scripture from memory.',PRACTICE_NAV_ID]]:[]),
  ['bible','Bible','Read a passage in context.',ROUTES.BIBLE_SUPPORT]
 ];
 return <div className="fire-home">
  <div className="fire-layout">
   <section className="fire-cover" aria-label="Jeremiah">
    <header className="fire-hero">
     <div><h1><BrandFlame/>Jeremiah</h1>
      {name&&<p>{greeting}, {name}</p>}
     </div>
     <button type="button" className="hm-profile" aria-label="Open profile" onClick={()=>onNavigate(ROUTES.PROFILE)}><ProfileMark/></button>
    </header>
    <div className="fire-motto">
     <blockquote>“His word was in mine heart as a <em>burning fire</em> shut up in my bones”</blockquote>
     <p>Jeremiah 20:9 · KJV</p>
    </div>
   </section>
   <div className="fire-today">
    <button type="button" className="fire-banner" onClick={begin}>
     <span className="fire-spark"><BrandFlame/></span>
     <span className="fire-invite">
      <strong>{resume?'Continue Where You Left Off':'Get Started'}</strong>
      <span>{resume?detail[resume.kind]:'Choose a starting point below'}</span>
     </span>
     <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={resume?'M4 12h16m-7-7 7 7-7 7':'M12 4v16m-7-7 7 7 7-7'}/>
     </svg>
    </button>
    <section ref={choices} tabIndex={-1} className="fire-tiles" aria-label="Explore Jeremiah">
     {tiles.map(([kind,label,detail,route])=><button type="button" key={kind} className={'fire-tile ft-'+kind} onClick={()=>onNavigate(route)}>
       <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[kind]}/></svg>
       <strong>{label}</strong>
       <span>{detail}</span>
     </button>)}
    </section>
    {active?.started&&resume?.kind!=='lesson'&&<button className="fire-last" onClick={openLesson}>{active.mastered?'Review':'Continue'} {title} · {percent}% →</button>}
    {withPractice&&!!(mastered||streak||due)&&<button className="fire-last" onClick={()=>onNavigate(PRACTICE_NAV_ID)}>
     {[due&&due+' ready for review',streak&&streak+'-day streak',mastered&&mastered+' mastered'].filter(Boolean).join(' · ')} →
    </button>}
    {lastRead?.book&&resume?.kind!=='bible'&&<button className="fire-last" onClick={()=>onNavigate(ROUTES.BIBLE_SUPPORT)}>Keep reading · {lastRead.book} {lastRead.chapter} →</button>}
    <footer className="hm-close"><strong>The Apostles’ Doctrine</strong><span className="hm-close-sep"> – </span><span className="hm-close-sub">A Pentecostal Experience</span></footer>
   </div>
  </div>
 </div>;
}

const ICONS=Object.freeze({
 lesson:'M5 2h14a3 3 0 0 1 3 3v2h-4V5a3 3 0 0 1 1-2M18 7v12a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3v-2h12v2a3 3 0 0 0 1 3M5 17V5a3 3 0 0 1 3-3M8 7h7M8 10h7M8 13h5',
 heart:'M19.5 12.57 12 20l-7.5-7.43A5 5 0 1 1 12 6.01a5 5 0 1 1 7.5 6.56Z',
 bible:'M12 5v16M3 4c3-1 6-1 9 1 3-2 6-2 9-1v16c-3-1-6-1-9 1-3-2-6-2-9-1Z',
 ask:'M21 11.5c0 4.7-4 8.5-9 8.5-1.3 0-2.7-.3-3.8-.8L3 21l1.7-4.7A8.2 8.2 0 0 1 3 11.5C3 6.8 7 3 12 3s9 3.8 9 8.5Z',
});
