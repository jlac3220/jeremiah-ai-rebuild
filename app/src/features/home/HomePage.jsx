import {todaysVerse} from '../../core/practice/standardsPractice.js';
import {useContext} from 'react';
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
import { readActivity, activityLine, askResume } from '../../core/lastActivity';
const BIBLE_LAST_KEY = 'jeremiah-bible-reader-last';
const store = () => { try { return learnerStorage(); } catch { return null; } };

function readJson(key) { try { return JSON.parse(store()?.getItem(key)||'null'); } catch { return null; } }

export default function HomePage({onNavigate}) {
 const today=todaysVerse();
 const data=getLearningDashboard();
 const active=data.active;
 const withPractice=practiceEnabled();
 const practice=withPractice?summarize(loadProgress(store())):null;
 const due=practice?.due.length||0;
 const streak=withPractice?practiceStreak(store()):0;
 const lastRead=readJson(BIBLE_LAST_KEY);
 const last=readActivity();
 const lastLine=activityLine(last);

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
 const tiles=[
  ['ask','Ask Jeremiah',ROUTES.ASK_JEREMIAH],
  ['lesson','Lessons',ROUTES.CLASSROOM],
  ...(withPractice?[['heart','Practice',PRACTICE_NAV_ID]]:[]),
  ['bible','Bible',ROUTES.BIBLE_SUPPORT]
 ];
 return <div className="fire-home">
  <div className="fire-layout">
   <section className="fire-cover" aria-label="Current lesson">
    <header className="fire-hero">
     <div><h1><BrandFlame/>Jeremiah</h1>
      <p>{name?greeting+', '+name:greeting}</p>
     </div>
     <button type="button" className="hm-profile" aria-label="Open profile" onClick={()=>onNavigate(ROUTES.PROFILE)}><ProfileMark/></button>
    </header>
    <div className="fire-current">
     <p>{shema?'The One True God  •  Lesson 1':active?.started?'Continue your study':'Lessons'}</p>
     <h2>{title}</h2>
     <div className="fire-progress"><progress value={percent} max="100" aria-label="Lesson progress"/>{percent}%</div>
     <button className="fire-start" onClick={openLesson}>{active?.mastered?'Review lesson':active?.started?'Continue lesson':'Start lesson'} <span aria-hidden="true">→</span></button>
    </div>
   </section>
   <div className="fire-today">
    <section className="fire-scripture">
     <h2>Today’s Scripture</h2>
     <blockquote>“{today?.kjvText}”</blockquote>
     <p>{today?.reference}  •  KJV</p>
    </section>
    {withPractice&&<button type="button" className="fire-review" onClick={()=>onNavigate(PRACTICE_NAV_ID)}>
     <span className="fire-orbit"><BrandFlame/></span>
     <span><strong>{mastered?mastered+' '+(mastered===1?'verse':'verses')+' mastered':'Scripture memory'}</strong>
      <small>{due?due+' ready for review':streak?streak+'-day streak · Keep practicing':'Practice a verse'}</small></span>
     <span aria-hidden="true">›</span>
    </button>}
    <section className="fire-tiles" aria-label="Your next steps">
     {tiles.map(([kind,label,route])=><button type="button" key={kind} className={'fire-tile ft-'+kind} onClick={()=>onNavigate(route)}>
       <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[kind]}/></svg>
       <span>{label}</span>
     </button>)}
    </section>
    {lastLine&&last.kind!=='lesson'&&<button className="fire-last" onClick={()=>openLast(last)}>{lastLine.lead} {lastLine.what} {lastLine.place} →</button>}
    {lastRead?.book&&last?.kind!=='bible'&&<button className="fire-last" onClick={()=>onNavigate(ROUTES.BIBLE_SUPPORT)}>Keep reading · {lastRead.book} {lastRead.chapter} →</button>}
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
