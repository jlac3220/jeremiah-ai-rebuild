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
import './HomeFlame.css';
import PageTip from '../../shared/layout/PageTip.jsx';

// Home (owner, Dec 13 2026: "not clear what to do… too busy… not color
// consistent… my flame"). Logo, one clear next step (with Jeremiah 20:9),
// three cards (today's verse removed, owner Dec 13). Colours come from the Jeremiah flame (index.css --flame-*).
// Talking to Jeremiah is the flame in the menu.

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
 const primary=active?.mastered?'Review lesson':active?.started?'Resume lesson':'Start lesson';
 const bibleNote=lastRead?.book?`Pick up in ${lastRead.book} ${lastRead.chapter||1}`:'Read any chapter in the KJV';

 return <div className="hm-page">
  <div className="hm-glow" aria-hidden="true"/>
  <div className="hm-column">
   {/* Page row above the banner (owner, Dec 14 2026): "Home" top left,
       profile top right, outside the banner. */}
   <div className="hm-top page-bar">
    <h1 className="hm-title">Home<PageTip page="home"/></h1>
    <button type="button" className="hm-profile" onClick={()=>onNavigate(ROUTES.PROFILE)} aria-label="Open profile">
     <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2"/></svg>
    </button>
   </div>
   {/* Open header like the Bible chapter title (owner, Dec 15 2026: "no
       borders and a fade into the existing background"). */}
   <section className="hm-head" aria-label="Jeremiah 20:9">
    <span className="hm-head-flame" aria-hidden="true"><BrandFlame/></span>
    <span className="hm-head-eyebrow">Jeremiah 20:9<i aria-hidden="true"> · </i>King James Version</span>
    <p className="hm-head-verse"><q>His word was in mine heart as a <em>burning fire</em> shut up in my bones</q></p>
   </section>

   {/* Back to whatever they were doing last (owner, Dec 14 2026). Not shown on a first visit. */}
   {lastLine?<button type="button" className={`hm-back hm-back-${last.kind}`} onClick={()=>openLast(last)}>
    <span className="hm-back-lead">{lastLine.lead}</span>
    <span className="hm-back-what">{lastLine.what} <em>{lastLine.place}</em></span>
    <span className="hm-back-go" aria-hidden="true">→</span>
   </button>:<div className="hm-back hm-back-start" role="note">
    {/* First visit (owner, Dec 14 2026): the bar is always there. */}
    <span className="hm-back-lead">Get started</span>
    <span className="hm-back-what">Pick one below to begin</span>
    <span className="hm-back-go" aria-hidden="true">↓</span>
   </div>}

   {streak>0&&<p className="hm-streak-row"><span className="hm-streak"><BrandFlame/>{streak}-day streak</span></p>}

   {/* Each place sells itself (owner, Dec 13 2026: "more of an advertisement
       for each"): a promise, what's waiting for you, one action. */}
   <section className="hm-ads" aria-label="Your next steps">
    {/* Ask has its own card; the banner above is only the Scripture (owner, Dec 14 2026). Typed chat. */}
    <AdCard kind="ask" icon={ICONS.ask} onClick={()=>onNavigate(ROUTES.ASK_JEREMIAH)}
     eyebrow="Ask Jeremiah" headline="Bring him your question."
     detail="Answers from Scripture" action="Ask"/>
    <AdCard kind="lesson" icon={ICONS.lesson} onClick={openLesson}
     eyebrow="Lessons"
     headline="Know what you believe, and why."
     action={active?primary:'See lessons'}/>
    {withPractice&&<AdCard kind="practice" icon={ICONS.heart} onClick={()=>onNavigate(PRACTICE_NAV_ID)}
     eyebrow="Practice" headline="Hide the Word in your heart."
     action={due?'Review now':'Practice'} count={due||null}/>}
    <AdCard kind="bible" icon={ICONS.bible} onClick={()=>onNavigate(ROUTES.BIBLE_SUPPORT)}
     eyebrow="Bible" headline="Read it for yourself."
     detail={bibleNote} action={lastRead?.book?'Keep reading':'Open the Bible'}/>
   </section>

   <p className="hm-close"><strong>The Apostles’ Doctrine</strong><span className="hm-close-sep"> – </span><span className="hm-close-sub">A Pentecostal Experience</span></p>
  </div>
 </div>;
}

const ICONS=Object.freeze({
 lesson:'m2 8 10-5 10 5-10 5Zm4 3v6c4 3 8 3 12 0v-6M22 8v9',
 heart:'M19.5 12.57 12 20l-7.5-7.43A5 5 0 1 1 12 6.01a5 5 0 1 1 7.5 6.56Z',
 bible:'M12 5v16M3 4c3-1 6-1 9 1 3-2 6-2 9-1v16c-3-1-6-1-9 1-3-2-6-2-9-1Z',
 ask:'M21 11.5c0 4.7-4 8.5-9 8.5-1.3 0-2.7-.3-3.8-.8L3 21l1.7-4.7A8.2 8.2 0 0 1 3 11.5C3 6.8 7 3 12 3s9 3.8 9 8.5Z',
});
// One place, sold in one card: eyebrow, a promise, what's waiting, one action.
function AdCard({kind,icon,eyebrow,headline,detail,action,onClick,count=null}){
 return <button type="button" className={'hm-ad hm-ad-'+kind} onClick={onClick}>
  <svg className="hm-ad-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon}/></svg>
  <span className="hm-ad-eyebrow">{eyebrow}{count?<b className="hm-ad-count">{count}</b>:null}</span>
  <strong className="hm-ad-headline">{headline}</strong>
  {detail&&<span className="hm-ad-detail">{detail}</span>}
  <span className="hm-ad-action">{action} <span aria-hidden="true">→</span></span>
 </button>;
}
