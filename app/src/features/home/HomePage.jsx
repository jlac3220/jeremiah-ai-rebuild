import { BrandFlame } from '../../shared/brand/BrandLogo';
import BrandLogo from '../../shared/brand/BrandLogo';
import { ROUTES } from '../../app/routes';
import { setBibleReaderIntent } from '../../core/bible/bibleReaderIntent';
import { CLASSROOM_ENTRY_INTENTS, setClassroomEntryIntent } from '../../core/classroom/classroomEntryIntent';
import { setActiveClassroomStandardId, setActiveClassroomSessionPreset } from '../../core/classroom/classroomSessionData';
import { getLearningDashboard } from '../../core/classroom/learningDashboard';
import { loadProgress } from '../../core/practice/spacedRepetition';
import { summarize, practiceStreak } from '../../core/practice/practiceHome';
import { PRACTICE_NAV_ID } from '../../shared/layout/navItems';
import { practiceEnabled } from '../practice/practiceRoute';
import './HomeFlame.css';

// Home (owner, Dec 13 2026: "not clear what to do… too busy… not color
// consistent… my flame"). Logo, one clear next step (with Jeremiah 20:9),
// two quiet tiles, today's verse. Colours come from the Jeremiah flame (index.css --flame-*).
// Talking to Jeremiah is the flame in the menu.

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
const BIBLE_LAST_KEY = 'jeremiah-bible-reader-last';
const store = () => { try { return window.localStorage; } catch { return null; } };

function scriptureForToday() {
 const now=new Date();
 const day=Math.floor(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate())/86400000);
 return DAILY_SCRIPTURES[day%DAILY_SCRIPTURES.length];
}
function readJson(key) { try { return JSON.parse(store()?.getItem(key)||'null'); } catch { return null; } }

export default function HomePage({onNavigate}) {
 const data=getLearningDashboard();
 const active=data.active;
 const verse=scriptureForToday();
 const withPractice=practiceEnabled();
 const practice=withPractice?summarize(loadProgress(store())):null;
 const due=practice?.due.length||0;
 const streak=withPractice?practiceStreak(store()):0;
 const lastRead=readJson(BIBLE_LAST_KEY);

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
 const primary=active?.mastered?'Review lesson':active?.started?'Resume lesson':'Start lesson';
 const lessonCode=active?.content.standardId?.split('.').slice(0,2).join('.')||'';
 const practiceNote=!practice?'':due?`${due} ${due===1?'verse':'verses'} ready to review`:practice.learning.length?'Keep learning your verse':practice.memorized.length?'Nothing due. Nice work.':'Memorize your first verse';
 const bibleNote=lastRead?.book?`Pick up in ${lastRead.book} ${lastRead.chapter||1}`:'Read any chapter in the KJV';

 return <div className="hm-page">
  <div className="hm-glow" aria-hidden="true"/>
  <div className="hm-column">
   <header className="hm-top">
    <BrandLogo/>
    <button type="button" className="hm-profile" onClick={()=>onNavigate(ROUTES.PROFILE)} aria-label="Open profile">
     <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2"/></svg>
    </button>
   </header>

   {streak>0&&<p className="hm-streak-row"><span className="hm-streak"><BrandFlame/>{streak}-day streak</span></p>}

   {/* The banner is the Scripture (owner, Dec 13 2026): why the flame, KJV Jeremiah 20:9. */}
   <section className="hm-next" aria-label="Jeremiah 20:9">
    <span className="hm-next-glow" aria-hidden="true"/>
    <span className="hm-next-flame" aria-hidden="true"><BrandFlame/></span>
    <p className="hm-fire"><q>But his word was in mine heart as a burning fire shut up in my bones</q><span>Jeremiah 20:9</span></p>
   </section>

   {/* Each place sells itself (owner, Dec 13 2026: "more of an advertisement
       for each"): a promise, what's waiting for you, one action. */}
   <section className="hm-ads" aria-label="Your next steps">
    <AdCard kind="lesson" icon={ICONS.lesson} onClick={openLesson}
     eyebrow={active?`Lessons${lessonCode?' · '+lessonCode:''}`:'Lessons'}
     headline="Know what you believe, and why."
     detail={active?active.content.standardTitle:'Choose your first lesson'}
     action={active?primary:'See lessons'}
     meter={active?active.percent:null}/>
    {withPractice
     ?<AdCard kind="practice" icon={ICONS.heart} onClick={()=>onNavigate(PRACTICE_NAV_ID)}
      eyebrow="Practice" headline="Hide his word in your heart."
      detail={practiceNote} action={due?'Review now':'Practice'} count={due||null}/>
     :<AdCard kind="practice" icon={ICONS.ask} onClick={()=>onNavigate(ROUTES.ASK_JEREMIAH)}
      eyebrow="Ask Jeremiah" headline="Bring him your question."
      detail="Answers from Scripture and the apostles' doctrine" action="Ask"/>}
    <AdCard kind="bible" icon={ICONS.bible} onClick={()=>onNavigate(ROUTES.BIBLE_SUPPORT)}
     eyebrow="Bible" headline="Read it for yourself."
     detail={bibleNote} action={lastRead?.book?'Keep reading':'Open the Bible'}/>
   </section>

   <button type="button" className="hm-verse" onClick={openToday} aria-label={`Today’s verse, ${verse.reference}. Read in context`}>
    <q>{verse.text}</q>
    <span>{verse.reference} · Today’s verse</span>
   </button>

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
function AdCard({kind,icon,eyebrow,headline,detail,action,onClick,count=null,meter=null}){
 return <button type="button" className={'hm-ad hm-ad-'+kind} onClick={onClick}>
  <svg className="hm-ad-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon}/></svg>
  <span className="hm-ad-eyebrow">{eyebrow}{count?<b className="hm-ad-count">{count}</b>:null}</span>
  <strong className="hm-ad-headline">{headline}</strong>
  <span className="hm-ad-detail">{detail}</span>
  {meter!=null&&<span className="hm-ad-meter" role="img" aria-label={`${meter}% covered`}><span style={{width:`${Math.max(3,Math.min(100,meter))}%`}}/></span>}
  <span className="hm-ad-action">{action} <span aria-hidden="true">→</span></span>
 </button>;
}
