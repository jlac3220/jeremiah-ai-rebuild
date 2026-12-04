import BrandLogo from '../../shared/brand/BrandLogo';
import { ROUTES } from '../../app/routes';
import { setBibleReaderIntent } from '../../core/bible/bibleReaderIntent';
import { CLASSROOM_ENTRY_INTENTS, setClassroomEntryIntent } from '../../core/classroom/classroomEntryIntent';
import { setActiveClassroomStandardId, setActiveClassroomSessionPreset } from '../../core/classroom/classroomSessionData';
import { getLearningDashboard } from '../../core/classroom/learningDashboard';
import './LearningDashboard.css';
import './JeremiahHomeExperience.css';
import './HomeRedesign.css';

// A small, verified KJV reading rotation while the old Rapid Fire service is
// rebuilt against the new curriculum. This is reading, not a graded quiz.
const DAILY_SCRIPTURES = Object.freeze([
 {reference:'Deuteronomy 6:4',text:'Hear, O Israel: The LORD our God is one LORD:'},
 {reference:'Deuteronomy 6:5',text:'And thou shalt love the LORD thy God with all thine heart, and with all thy soul, and with all thy might.'},
 {reference:'John 3:16',text:'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.'},
 {reference:'Mark 12:29',text:'And Jesus answered him, The first of all the commandments is, Hear, O Israel; The Lord our God is one Lord:'},
 {reference:'Isaiah 44:6',text:'Thus saith the LORD the King of Israel, and his redeemer the LORD of hosts; I am the first, and I am the last; and beside me there is no God.'},
 {reference:'1 Timothy 2:5',text:'For there is one God, and one mediator between God and men, the man Christ Jesus;'},
 {reference:'Acts 2:38',text:'Then Peter said unto them, Repent, and be baptized every one of you in the name of Jesus Christ for the remission of sins, and ye shall receive the gift of the Holy Ghost.'}
]);

function scriptureForToday() {
 const now=new Date();
 const day=Math.floor(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate())/86400000);
 return DAILY_SCRIPTURES[day%DAILY_SCRIPTURES.length];
}

export default function HomePage({onNavigate}) {
 const data=getLearningDashboard();
 const active=data.active;
 const verse=scriptureForToday();
 function openLesson() {
  if (!active) {onNavigate(ROUTES.CLASSROOM);return;}
  setClassroomEntryIntent(active.started?CLASSROOM_ENTRY_INTENTS.RESUME:CLASSROOM_ENTRY_INTENTS.DIRECT);
  setActiveClassroomStandardId(active.content.standardId);
  setActiveClassroomSessionPreset(active.preset);
  onNavigate(ROUTES.CLASSROOM_LESSON);
 }
 function openToday() {
  setBibleReaderIntent(verse.reference,{returnRoute:ROUTES.HOME,source:'home-daily-scripture'});
  onNavigate(ROUTES.BIBLE_SUPPORT);
 }
 // The single primary action on Home: resume (or start) the active lesson.
 const primary=active?.mastered?'Review lesson':active?.started?'Resume lesson':'Start lesson';
 return <div className="ld-page ld-home jh-page jx-home hv-home">
  <div className="hv-frame">
   <div className="hv-column">
    <header className="hv-masthead">
     <h1><BrandLogo/></h1>
      <button type="button" className="hv-profile" onClick={()=>onNavigate(ROUTES.PROFILE)} aria-label="Open profile">
       <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 21v-1a7 7 0 0 1 14 0v1"/></svg>
      </button>
    </header>

    <section className="hv-focus" aria-labelledby="jx-welcome-title">
     <div className="hv-intro">
      <h2 id="jx-welcome-title">Explore Scripture</h2>
      <p>From Moses to the apostles, study Scripture, practice what you learn, and ask Jeremiah your questions.</p>
     </div>
     <div className="hv-focus-scripture">
      <h3 className="hv-label">Today’s Verse</h3>
      <blockquote>“{verse.text}”</blockquote>
      <div className="hv-ref-row"><span className="hv-ref">{verse.reference} <i>KJV</i></span><button type="button" className="hv-link" onClick={openToday}>Read in context</button></div>
     </div>
    </section>

    <section className="hv-next" aria-labelledby="jx-next-title">
     <div className="hv-focus-next">
      <h2 id="jx-next-title" className="hv-label">Your next lesson</h2>
      {active&&<div className="hv-lesson">
       <span className="hv-lesson-mark" aria-hidden="true">{active.content.standardId?.split('.').slice(0,2).join('.')||'01'}</span>
       <span><strong>{active.content.standardTitle}</strong><small>{active.started&&(active.move?.title||'Your place is saved')}</small></span>
      </div>}
      {active?.percent>0&&<div className="hv-meter" role="img" aria-label={`${active.percent}% covered`}><span style={{width:`${Math.max(0,Math.min(100,active.percent))}%`}}/></div>}
      <div className="hv-actions">
       <button type="button" className="hv-primary" onClick={openLesson}>{primary}</button>
       <button type="button" className="hv-link" onClick={()=>onNavigate(ROUTES.PROGRESS)}>View progress</button>
      </div>
     </div>
    </section>
   </div>
  </div>
 </div>;
}
