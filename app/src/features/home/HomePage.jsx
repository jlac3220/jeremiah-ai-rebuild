import BrandLogo, {BrandFlame} from '../../shared/brand/BrandLogo';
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

// Desktop reference columns: the same verified KJV texts as the rotation
// above, read as one witness from the Law to the apostles.
const byRef=r=>DAILY_SCRIPTURES.find(v=>v.reference===r);
const THREAD=Object.freeze([['The Law','Deuteronomy 6:4'],['The Prophets','Isaiah 44:6'],['Jesus','Mark 12:29'],['The Apostles','1 Timothy 2:5']].map(([voice,r])=>({voice,...byRef(r)})));
const CORNERSTONES=Object.freeze(['Deuteronomy 6:4','Acts 2:38'].map(byRef));

function scriptureForToday() {
 const now=new Date();
 const day=Math.floor(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate())/86400000);
 return DAILY_SCRIPTURES[day%DAILY_SCRIPTURES.length];
}

function ExperienceArrow(){return <span className="jx-arrow" aria-hidden="true">↗</span>;}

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
   <aside className="hv-rail hv-rail-left" aria-label="One God through Scripture">
    <span className="hv-rail-eyebrow">ONE GOD THROUGH SCRIPTURE</span>
    <ol className="hv-thread">{THREAD.map(t=><li key={t.reference}><span>{t.voice}</span><strong>{t.reference}</strong><q>{t.text}</q></li>)}</ol>
   </aside>
   <div className="hv-column">
    <header className="hv-hero">
     <div className="hv-topline">
      <BrandLogo/>
      <button type="button" className="hv-profile" onClick={()=>onNavigate(ROUTES.PROFILE)} aria-label="Open profile">
       <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 21v-1a7 7 0 0 1 14 0v1"/></svg>
      </button>
     </div>
     <span className="hv-flame" aria-hidden="true"><BrandFlame/></span>
     <p className="hv-overline">KING JAMES BIBLE <span aria-hidden="true">·</span> APOSTLES’ DOCTRINE</p>
     <h1 id="jx-hero-title">Know the Word. <em>Understand why.</em></h1>
     <p className="hv-intro">From Moses to the apostles, Jeremiah guides you from reading to understanding.</p>
    </header>

    <section className="hv-focus" aria-labelledby="jx-daily-title">
     <div className="hv-focus-scripture">
      <span className="hv-label">TODAY’S SCRIPTURE</span>
      <h2 id="jx-daily-title" className="hv-visually-hidden">Today's Scripture</h2>
      <blockquote>“{verse.text}”</blockquote>
      <div className="hv-ref-row"><span className="hv-ref">{verse.reference} <i>KJV</i></span><button type="button" className="hv-link" onClick={openToday}>Read in context <ExperienceArrow/></button></div>
     </div>
     <div className="hv-focus-next">
      <span className="hv-label">YOUR NEXT STEP</span>
      {active&&<div className="hv-lesson">
       <span className="hv-lesson-mark" aria-hidden="true">{active.content.standardId?.split('.').slice(0,2).join('.')||'01'}</span>
       <span><strong>{active.content.standardTitle}</strong><small>{active.started?(active.move?.title||'Your place is saved'):'Start with the first confession'}{' · '}{active.percent}% covered</small></span>
      </div>}
      {active&&<div className="hv-meter" role="img" aria-label={`${active.percent}% covered`}><span style={{width:`${Math.max(0,Math.min(100,active.percent))}%`}}/></div>}
      <button type="button" className="hv-primary" onClick={openLesson}>{primary} <ExperienceArrow/></button>
     </div>
    </section>

    <nav className="hv-jumps" aria-labelledby="jx-paths-title">
     <h2 id="jx-paths-title" className="hv-section-title">Continue another way</h2>
     <div className="hv-jump-grid">
      <JumpLink icon="ask" title="Talk with Jeremiah" note="Ask a question from Scripture" onClick={()=>onNavigate(ROUTES.ASK_JEREMIAH)}/>
      <JumpLink icon="bible" title="Open the Bible" note="Read any chapter in the KJV" onClick={()=>onNavigate(ROUTES.BIBLE_SUPPORT)}/>
      <JumpLink icon="study" title="Explore the studies" note="See the full path of study" onClick={()=>onNavigate(ROUTES.CLASSROOM)}/>
      <JumpLink icon="grow" title="Your learning journey" note="The ground you have covered" onClick={()=>onNavigate(ROUTES.PROGRESS)}/>
     </div>
    </nav>
   </div>
   <aside className="hv-rail hv-rail-right" aria-label="Cornerstones">
    <span className="hv-rail-eyebrow">CORNERSTONES</span>
    {CORNERSTONES.map(c=><figure key={c.reference} className="hv-corner"><blockquote>“{c.text}”</blockquote><figcaption>{c.reference} · KJV</figcaption></figure>)}
   </aside>
  </div>
 </div>;
}

const JUMP_ICONS={
 ask:'M4 5h16v11H9l-5 4z',
 bible:'M4 4h7a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-7a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h7z',
 study:'M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5',
 grow:'M5 20V11M12 20V5M19 20v-6'
};
function JumpLink({icon,title,note,onClick}){
 return <button type="button" className={'hv-jump hv-jump-'+icon} onClick={onClick}>
  <span className="hv-jump-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={JUMP_ICONS[icon]}/></svg></span>
  <span className="hv-jump-copy"><strong>{title}</strong><small>{note}</small></span>
  <span className="hv-chevron" aria-hidden="true">›</span>
 </button>;
}
