import {CHARACTER_ART} from '../../data/curriculum/characterArt.js';
import {parseStandardReference,verifiedItemFor} from '../../core/practice/standardsPractice.js';
import {loadKjvChapter,buildPassageItem} from '../../core/practice/passageSource.js';
import {setBibleReaderIntent} from '../../core/bible/bibleReaderIntent.js';
import {GALLERY_ART} from '../../data/curriculum/visualCatalog.js';
import {useContext,useRef,useEffect,useState} from 'react';
import {FamilyContext} from '../../account/FamilyContext.js';
import {loadLedger,masteredEntries} from '../../core/practice/masteryEvidence.js';
import {BrandFlame} from '../../shared/brand/BrandLogo.jsx';
import ProfileMark from '../../account/ProfileMark.jsx';
import {learnerStorage} from '../../account/learnerStorage.js';
import { loadLessonStore } from '../../core/practice/memoryLesson.js';
import { ROUTES } from '../../app/routes';
import { CLASSROOM_ENTRY_INTENTS, setClassroomEntryIntent } from '../../core/classroom/classroomEntryIntent';
import { setActiveClassroomStandardId, setActiveClassroomSessionPreset } from '../../core/classroom/classroomSessionData';
import { getLearningDashboard } from '../../core/classroom/learningDashboard';
import { loadProgress } from '../../core/practice/spacedRepetition';
import { summarize, practiceStreak } from '../../core/practice/practiceHome';
import { PRACTICE_NAV_ID, LESSON_ICON, PRACTICE_ICON } from '../../shared/layout/navItems';
import { practiceEnabled } from '../practice/practiceRoute';
import { readActivity, askResume, chooseDiscovery, LAST_ACTIVITY_MAX_AGE_MS } from '../../core/lastActivity';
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


 function openLesson(active=data.active) {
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
 // A stale activity pointer must never produce a button to an empty screen.
 const verseStore=withPractice?loadLessonStore(store()):null;
 const verseKey=last?.kind==='practice'?last.key:verseStore?.current;
 const verse=verseStore?.items?.[verseKey];
 const bible=lastRead?.book?{kind:'bible'}:null;
 const lesson=active?.started&&!active.mastered?{kind:'lesson'}:null;
 const memory=verse?.item?.reference&&Date.now()-verse.updatedAt<=LAST_ACTIVITY_MAX_AGE_MS?{kind:'practice',key:verseKey,label:verse.item.reference}:null;
 const candidates={bible,lesson,practice:memory,ask:last?.kind==='ask'&&hasConversation()?last:null};
 const recent=last&&Object.hasOwn(candidates,last.kind)?candidates[last.kind]:null;
 const resume=recent||lesson||bible||(!last&&memory);
 const detail={
  lesson:'Lessons: '+title+' · '+percent+'%',
  ask:'Ask Jeremiah: '+(recent?.kind==='ask'&&recent.label?recent.label:'Previous conversation'),
  practice:'Practice: '+memory?.label,
  bible:'Bible: '+(last?.kind==='bible'&&last.label?last.label:lastRead?.book+' '+(lastRead?.chapter||1))
 };
 const tiles=[
  ['ask','Ask Jeremiah','Talk through a Bible question.',ROUTES.ASK_JEREMIAH],
  ['lesson','Lessons','Learn what you believe and why.',ROUTES.CLASSROOM],
  ...(withPractice?[['practice','Practice','Recite Scripture from memory.',PRACTICE_NAV_ID]]:[]),
  ['bible','Bible','Read a passage in context.',ROUTES.BIBLE_SUPPORT]
 ];
 return <div className="fire-home">
  <div className="fire-layout">
   <section className="fire-cover" aria-label="Jeremiah">
    <header className="fire-hero">
     <BrandFlame/>
     <div className="fire-wordmark"><h1>Jeremiah</h1>
      <p>{greeting}{name && ", " + name}</p>
     </div>
     <button type="button" className="hm-profile" aria-label="Open profile" onClick={()=>onNavigate(ROUTES.PROFILE)}><ProfileMark/></button>
    </header>
    <DailyDiscovery withPractice={withPractice} onNavigate={onNavigate}
     standards={data.standards} openLesson={openLesson}/>
   </section>
   <div className="fire-today">
    {resume&&<button type="button" className="fire-banner" data-resume-area={resume?.kind} onClick={()=>openLast(resume)}>
     {['lesson','bible'].includes(resume.kind)
      ? <img className="fire-resume-icon" src="/brand/resume-book.svg" alt=""/>
      : <DestinationIcon kind={resume.kind} className="fire-resume-icon"/>}
     <span className="fire-invite">
      <strong>Continue Where You Left Off</strong>
      <span>{detail[resume.kind]}</span>
      {resume.kind==='lesson'&&percent>0&&<span className="fire-progress" aria-hidden="true">
       <span style={{width:Math.min(100,percent)+'%'}}/>
      </span>}
     </span>
     <svg className="fire-resume-arrow" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 12h16m-7-7 7 7-7 7"/>
     </svg>
    </button>}
    <section className="fire-tiles" aria-label="Explore Jeremiah">
     {tiles.map(([kind,label,detail,route])=><button type="button" key={kind} className={'fire-tile ft-'+kind} onClick={()=>onNavigate(route)}>
       <DestinationIcon kind={kind}/>
       <span className="fire-tile-copy"><strong>{label}</strong><span>{detail}</span></span>
     </button>)}
    </section>
    {active?.started&&resume?.kind!=='lesson'&&<button className="fire-last" onClick={()=>openLesson()}>{active.mastered?'Review':'Continue'} {title} · {percent}% →</button>}
    {withPractice&&!!(mastered||streak||due)&&<button className="fire-last" onClick={()=>onNavigate(PRACTICE_NAV_ID)}>
     {[due&&due+' ready for review',streak&&streak+'-day streak',mastered&&mastered+' mastered'].filter(Boolean).join(' · ')} →
    </button>}
    {lastRead?.book&&resume?.kind!=='bible'&&<button className="fire-last" onClick={()=>onNavigate(ROUTES.BIBLE_SUPPORT)}>Keep reading · {lastRead.book} {lastRead.chapter} →</button>}
    <footer className="hm-close">
     <BrandFlame/>
     <strong>The Apostles’ Doctrine</strong>
     <span className="hm-close-sub">A Pentecostal Experience</span>
    </footer>
   </div>
  </div>
 </div>;
}

function hasConversation(){
 try{
  const messages=JSON.parse(sessionStorage.getItem('jeremiah.ask.messages.v1')||'[]');
  return Array.isArray(messages)&&messages.some(m=>m?.role==='user'&&m.text?.trim());
 }catch{return false;}
}
function DestinationIcon({kind,className}){
 return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor"
  strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[kind]}/></svg>;
}
const ICONS=Object.freeze({
 lesson:LESSON_ICON,
 practice:PRACTICE_ICON,
 bible:'M12 5v16M3 4c3-1 6-1 9 1 3-2 6-2 9-1v16c-3-1-6-1-9 1-3-2-6-2-9-1Z',
 ask:'M21 11.5c0 4.7-4 8.5-9 8.5-1.3 0-2.7-.3-3.8-.8L3 21l1.7-4.7A8.2 8.2 0 0 1 3 11.5C3 6.8 7 3 12 3s9 3.8 9 8.5Z',
});


// Each scene is paired with a standards passage and a related classroom entry.
function scene(name,reference,alt,portrait){
 return {src:'/images/discovery/'+name+'.webp',reference,alt,portrait};
}
const topics=[
 [scene('well','John 4:24','Jesus and the Samaritan woman at the well',CHARACTER_ART.jesusMinistry),[
  'What does it mean to worship in spirit and in truth?',
  'Why did Jesus say God is a Spirit?',
  'Does worship depend on where you are?'
 ],'OG.2.1.18','God as Spirit'],
 [scene('passover','Exodus 12:13','A marked doorway on the night of Passover'),[
  'Why was the doorway marked at Passover?',
  'What did the blood on the doorposts signify?',
  'What did God promise the families inside?'
 ],'NB.2.2.18','Sacrifice, blood, and cleansing'],
 [scene('philip','Acts 8:36','Philip and the Ethiopian official read a scroll together'),[
  'Why did the Ethiopian official ask to be baptized?',
  'What did Philip explain on the road?',
  'What happened when they came to water?'
 ],'NB.5.6.18','Water baptism in Acts'],
 [GALLERY_ART.moses,[
  'Why did Moses tell Israel to listen?',
  'What does it mean that the LORD is one?',
  'Why is the Shema central to Israel’s faith?'
 ]],
 [scene('temple','Luke 2:52','Jesus as a boy among teachers in the temple',CHARACTER_ART.jesusTemple),[
  'What does Luke tell us about Jesus growing up?',
  'How did Jesus grow in wisdom?',
  'What does Jesus’ childhood reveal about His humanity?'
 ],'OG.10.1.18','The deity and humanity of Jesus'],
 [scene('rainbow','Genesis 9:13','A rainbow over the mountains after the flood'),[
  'What promise did the rainbow represent?',
  'Why did God give Noah a sign?',
  'What is a covenant?'
 ],'OG.3.3.18','God’s covenant promises'],
 [GALLERY_ART.prophets,[
  'Why does God call Himself the first and the last?',
  'What makes God different from an idol?',
  'How did Isaiah describe the one God?'
 ]],
 [scene('nicodemus','John 3:5','Jesus speaking with Nicodemus at night',CHARACTER_ART.jesusMinistry),[
  'What did Jesus mean by being born again?',
  'Why did Jesus speak of water and the Spirit?',
  'What did Jesus tell Nicodemus about entering God’s kingdom?'
 ],'NB.6.1.18','The necessity of spiritual birth'],
 [scene('tomb','Matthew 28:6','The empty tomb at dawn with the stone rolled aside'),[
  'Why was the tomb empty?',
  'What did the angel tell the women at the tomb?',
  'Why is the resurrection central to the gospel?'
 ],'NB.3.1.18','The death, burial, and resurrection of Jesus'],
 [GALLERY_ART.jesus,[
  'Why did Jesus quote Moses to the scribe?',
  'How did Jesus answer the scribe’s question?',
  'What did Jesus teach about the one God?'
 ]],
 [scene('scrolls','Acts 17:11','Scripture scrolls open for study in Berea'),[
  'How did the Bereans test what they heard?',
  'Why did the Bereans search the Scriptures daily?',
  'How can we check a teaching against Scripture?'
 ],'OG.15.3.18','Discernment and doctrinal maturity'],
 [GALLERY_ART.apostles,[
  'Why did Paul talk about idols in a letter about food?',
  'What did Paul teach Corinth about the one God?',
  'How did Paul explain the difference between God and idols?'
 ]]
];

function localDay(){
 const now=new Date();
 return Math.floor(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/86400000);
}
function DailyDiscovery({withPractice,onNavigate,standards,openLesson}){
 const [day,setDay]=useState(localDay);
 const dialog=useRef(null);
 useEffect(()=>{
  let timer;
  function refresh(){
   clearTimeout(timer);
   if(!dialog.current?.open)setDay(localDay());
   const now=new Date();
   timer=setTimeout(refresh,new Date(now.getFullYear(),now.getMonth(),now.getDate()+1)-now+100);
  }
  refresh();
  document.addEventListener('visibilitychange',refresh);
  return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',refresh);};
 },[]);
 const [art,questions,id='OG.1.LESSON.18',title='One God · The confession through Scripture']=topics[day%topics.length];
 const lesson=standards.find(s=>s.content.standardId===id);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState('');
 const request=useRef(0);
 const question=questions[Math.floor(day/topics.length)%questions.length];
 const passage=art===GALLERY_ART.apostles?'1 Corinthians 8:4-6':art.reference;
 async function explore(kind){
  if(kind==='practice'){
   const token=++request.current;
   const p=parseStandardReference(passage);
   let item=p&&verifiedItemFor(p);
   if(!item&&p){
    setLoading(true);
    const data=await loadKjvChapter(p.book,p.chapter);
    if(token!==request.current||!dialog.current?.open)return;
    setLoading(false);
    if(!data.error)item=buildPassageItem({...p,verses:data.verses}).item;
   }
   if(!item){setError('This verse could not load. Try again or choose another option.');return;}
   chooseDiscovery('practice',item);
   dialog.current.close();
   return onNavigate(PRACTICE_NAV_ID);
  }
  dialog.current.close();
  if(kind==='lesson')return openLesson(lesson);
  if(kind==='bible'){
   setBibleReaderIntent(art.reference);
   return onNavigate(ROUTES.BIBLE_SUPPORT);
  }
  chooseDiscovery('ask',question+' ('+art.reference+')');
  onNavigate(ROUTES.ASK_JEREMIAH);
 }
 return <>
  <button type="button" className="daily-scene" aria-haspopup="dialog" onClick={()=>dialog.current.showModal()}>
   <img src={art.src} alt={art.alt} fetchPriority="high"/>
   <span className="daily-question">{question}</span>
   <span className="daily-link">{art.reference} <i aria-hidden="true"/> Explore →</span>
  </button>
  <dialog ref={dialog} className="daily-panel" aria-labelledby="daily-heading" onClose={()=>{request.current++;setLoading(false);setError('');setDay(localDay());}}>
   <button className="daily-close" aria-label="Close" onClick={()=>dialog.current.close()}>×</button>
   <small>{art.reference}</small>
   <h2 id="daily-heading">{question}</h2>
   {[
    ['ask','Ask Jeremiah','Review the question before sending'],
    ...(lesson?[['lesson','Lessons',title]]:[]),
    ...(withPractice?[['practice','Practice',loading?'Opening verse…':'Memorize '+passage]]:[]),
    ['bible','Bible','Read '+art.reference+' in context']
   ].map(([kind,label,description])=><button type="button" disabled={loading&&kind==='practice'} key={kind} className={'daily-path ft-'+kind} onClick={()=>explore(kind)}>
    <strong>{label}</strong><span>{description}</span>
   </button>)}
  {error&&<p role="alert">{error}</p>}
  </dialog>
 </>;
}
