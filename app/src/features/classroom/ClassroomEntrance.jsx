import {needLive} from '../live/liveVoiceStore.js';
import '../live/ModeSheet.css';
import LessonStudy from '../live/LessonStudy.jsx';
import {studyLine} from '../../core/practice/lessonLink.js';
import {LIVE_MOCK_PREVIEW_BUILD} from '../live/liveRoute.js';
import {isStandalonePilot} from '../pilot/standalonePilot.js';
import { courseOutline, lessonPassage, lessonTitle } from '../../core/classroom/courseGuide.js';
import {practiceArt} from '../../data/curriculum/dailyDiscovery.js';
import { canOpenLesson, openToUsers } from '../../core/classroom/lessonAccess.js';
import { ROUTES } from '../../app/routes';
import { getLearningDashboard } from '../../core/classroom/learningDashboard';
import { CURRICULUM_STUDIES } from '../../core/classroom/content/curriculumContent';
import { getActiveClassroomStandardId, getActiveClassroomStudyId, setActiveClassroomStudyId, setActiveClassroomStandardId, setActiveClassroomSessionPreset } from '../../core/classroom/classroomSessionData';
import { setClassroomEntryIntent, CLASSROOM_ENTRY_INTENTS } from '../../core/classroom/classroomEntryIntent';
import '../home/LearningDashboard.css';
import './ClassroomEntrance.css';
import './JeremiahClassroomTheme.css';
import '../profile/ProfilePage.css';
import '../practice/PracticeMemory.css';
import PageTip from '../../shared/layout/PageTip.jsx';

// The Practice verse card (owner, Dec 15 2026: "Love this card … use where
// appropriate"), for a lesson: Lesson N, its title, the domain's anchor verse
// from the standards, progress and one orange button.
function splitAnchor(anchor){const m=String(anchor||'').match(/^(.*?)\s+—\s+"?(.*?)"?$/);return m?{ref:m[1],text:m[2]}:null;}
export function LessonCard({ study, lesson, eyebrow, onGo }) {
  const domain=study.domains.find((d)=>d.id===lesson.content.domainId);
  const title=lessonTitle(lesson.content);
  const verse=splitAnchor(domain?.anchor);
  const pct=lesson.mastered?100:Math.max(0,Math.min(100,Math.round(lesson.percent||0)));
  const lit=Math.round(pct/20);
  const status=lesson.mastered?'Mastered':lesson.started?`${pct}% done`:'Not started';
  const line=lesson.mastered?'Come back to it any time to keep it fresh.':lesson.started?'Your place is saved. Pick up where you left off.':null;
  const action=lesson.mastered?'Revisit lesson':lesson.started?'Continue your lesson':'Begin your lesson';
  return <div className="pwj ln-card"><article className="pm-focus" aria-labelledby="ln-card-title">
    <p className="pm-eyebrow">{eyebrow}{domain?` · Lesson ${domain.number} of ${study.domains.length}`:''}</p>
    <h2 id="ln-card-title">{title}</h2>
    <p className="pm-topic">{study.title}</p>
    {verse&&<><blockquote className="pm-verse">{verse.text}</blockquote><p className="ln-ref">{verse.ref}</p></>}
    <div className="pm-progress" aria-label={status}>{[0,1,2,3,4].map((i)=><i key={i} className={i<lit?'is-on':''}/>)}<span>{status}</span></div>
    {line&&<p className="pm-line">{line}</p>}
    <button type="button" className="pm-go" onClick={onGo}>{action}</button>
  </article></div>;
}

// Shared with Progress: lessons left after grouped lessons absorb their standards,
// one lesson per domain, and opening a lesson.
export function lessonPool(data){const covered=new Set(data.standards.flatMap((s)=>s.content.coveredStandards?.map((x)=>x.id)||[]));return data.standards.filter((s)=>!covered.has(s.content.standardId));}
export function courseDomains(study,pool){
  const lessons=pool.filter((s)=>s.content.studyId===study.id);
  return study.domains.map((domain)=>{
    const list=lessons.filter((s)=>s.content.domainId===domain.id);
    const mastered=list.length>0&&list.every((s)=>s.mastered);
    const started=list.some((s)=>s.started);
    const next=list.filter((s)=>s.started&&!s.mastered).sort((x,y)=>y.state.lastUpdatedAt-x.state.lastUpdatedAt)[0]||list.find((s)=>!s.mastered)||list[0];
    return {domain,next,mastered,started};
  }).filter((d)=>d.next);
}
// A lesson that isn't open yet stays listed, but can't be tapped. The owner can
// still open it, and sees that users can't.
const Lock=()=><svg className="ln-lock" aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>;
const lockNote=id=>openToUsers(id)?null:canOpenLesson(id)?'Locked for users':'Coming soon';
export function currentLesson(all){const pool=all.filter((s)=>canOpenLesson(s.content.standardId));return pool.filter((s)=>s.started).sort((a,b)=>b.state.lastUpdatedAt-a.state.lastUpdatedAt)[0]||pool.find((s)=>s.content.studyId===CURRICULUM_STUDIES[0].id);}
export function enterLesson(lesson,onNavigate){
  setActiveClassroomStudyId(lesson.content.studyId);
  setActiveClassroomStandardId(lesson.content.standardId);
  setActiveClassroomSessionPreset(lesson.preset);
  setClassroomEntryIntent(lesson.started?CLASSROOM_ENTRY_INTENTS.RESUME:CLASSROOM_ENTRY_INTENTS.DIRECT);
  onNavigate(ROUTES.CLASSROOM_LESSON);
}
export function LessonRows({ domains, onPick }){
  const status=(d)=>d.mastered?'Mastered':d.started?'In progress':'Not started';
  return domains.map((d)=>({...d,id:d.next.content.standardId})).map((d)=><button type="button" disabled={!canOpenLesson(d.id)} className={`pf-row ln-row${d.mastered?' is-done':''}`} key={d.domain.id} onClick={()=>onPick(d.next)}>
    <span className="ln-num" aria-hidden="true">{d.mastered?'✓':String(d.domain.number).padStart(2,'0')}</span>
    <span className="pf-row-text"><strong>{lessonTitle(d.next.content)}</strong><small>{lockNote(d.id)||status(d)}</small></span>
    {canOpenLesson(d.id)?<span className="pf-go" aria-hidden="true">›</span>:<Lock/>}
  </button>);
}

// Only the two lesson entrances use this treatment. Keep LessonCard available
// for Progress and use the same course/session selection as the lesson player.
// Under the lessons, so it is there all week (owner, Dec 24 2026).
function StudyRow(){
  const state=getLearningDashboard().standards.find(s=>s.content.standardId===LESSON_ONE)?.state;
  return state&&<LessonStudy state={state} className="pf-row">
    <img className="course-art" alt="" src={practiceArt('Deuteronomy 6:4')?.src}/>
    <span className="pf-row-text"><strong>What to study</strong><small>{studyLine(state,window.localStorage)||'Review the chapter you finished'}</small></span>
    <span className="pf-go" aria-hidden="true">›</span>
  </LessonStudy>;
}
const LESSON_ONE='OG.1.LESSON.18';
// In Basic this offers Live first.
const openAloud=()=>needLive({label:'Go to the lesson',run:()=>{window.location.hash='lesson-aloud';}});
const aloudOn=()=>LIVE_MOCK_PREVIEW_BUILD&&!isStandalonePilot();
function FeaturedLesson({study,lesson,onGo,inCourse=false}){
  const domain=study.domains.find(d=>d.id===lesson.content.domainId);
  const anchor=splitAnchor(domain?.anchor);
  const shema=lesson.content.standardId===LESSON_ONE;
  const title=lessonTitle(lesson.content);
  // Use the lesson's own supporting passage, including Eden in New Birth 1.
  const parallel=shema&&lesson.content.brain?.requiredScripture?.find(s=>s.reference==='Mark 12:29');
  const art=practiceArt(lessonPassage(domain?.id)||anchor?.ref);
  const percent=Math.max(0,Math.min(100,Math.round(lesson.percent||0)));
  return <article className={'study-feature'+(art?' with-art':'')} aria-labelledby="study-feature-title">
    {art&&<img src={art.src} alt={art.alt} style={{objectPosition:art.focal}}/>}
    <div className="study-lead">
      <p className="study-kicker">{!inCourse&&study.title+' · '}{domain&&'Lesson '+domain.number+' of '+study.domains.length}</p>
      <h2 id="study-feature-title">{title}</h2>
      {anchor&&<details className="study-anchor">
        <summary>{anchor.ref}{parallel?'  ·  '+parallel.reference:''}</summary>
        <blockquote>{anchor.text}<cite>{anchor.ref}</cite></blockquote>
        {parallel&&<blockquote>{parallel.text}<cite>{parallel.reference}</cite></blockquote>}
      </details>}
      {lesson.started&&!lesson.mastered&&<div className="study-percent"><progress max="100" value={percent} aria-label="Lesson progress"/>{percent}% complete</div>}
      <button type="button" onClick={onGo}>{lesson.mastered?'Revisit lesson':lesson.started?'Continue lesson':'Begin lesson'} <span aria-hidden="true">→</span></button>
      {shema&&aloudOn()&&<button type="button" className="study-aloud" onClick={openAloud}>Take it out loud with Jeremiah <span className="mode-tag">Live</span></button>}
    </div>
  </article>;
}

function CourseItem({item, onNavigate}) {
  const {domain, next, mastered, started} = item;
  const open = canOpenLesson(next.content.standardId), note = lockNote(next.content.standardId);
  const passage = splitAnchor(domain.anchor)?.ref;
  const art = practiceArt(lessonPassage(domain.id) || passage);
  return <li>
    <button type="button" className="course-item" disabled={!open} onClick={()=>enterLesson(next,onNavigate)}>
      {art && <img src={art.src} alt="" loading="lazy" style={{objectPosition:art.focal}}/>}
      <span className="course-text">
        <small>Lesson {domain.number}{passage && <span> · {passage}</span>}</small>
        <strong>{lessonTitle(next.content)}</strong>
        {note ? <span className="course-status">{note}</span> : (mastered || started) && <span className="course-status">{mastered?'✓ Mastered':'In progress'}</span>}
      </span>
      {open ? <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16"><path d="m5 2 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg> : <Lock/>}
    </button>
  </li>;
}

export function ClassroomStudyRoom({ onNavigate }) {
  const study = CURRICULUM_STUDIES.find(s=>s.id===getActiveClassroomStudyId()) || CURRICULUM_STUDIES[0];
  const pool = lessonPool(getLearningDashboard()).filter(s=>s.content.studyId===study.id);
  const domains = courseDomains(study,pool);
  const openPool = pool.filter(s=>canOpenLesson(s.content.standardId));
  const selected = openPool.find(s=>s.content.standardId===getActiveClassroomStandardId());
  const recent = selected || currentLesson(openPool) || openPool[0];
  // A completed standard may still have unfinished work in the same lesson.
  const after = recent?.mastered && domains.find(d=>d.domain.id===recent.content.domainId)?.next;
  const active = after && canOpenLesson(after.content.standardId) ? after : recent;
  const sections = courseOutline(domains,active?.content.domainId);
  const done = domains.filter(d=>d.mastered).length;
  return <div className="ld-page ld-nav-page pf-page ln-page study-door ln-course"><div className="ld-content">
    <header className="ld-header page-bar"><h1 className="page-bar-title">{study.title}</h1></header>
    <div className="course-cover">
      <button type="button" className="ln-back" aria-label="All lessons" title="All lessons" onClick={()=>onNavigate(ROUTES.CLASSROOM)}>
        <svg aria-hidden="true" width="19" height="19" viewBox="0 0 20 20"><path d="m12 4-6 6 6 6" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/></svg>
      </button>
      {active && <FeaturedLesson inCourse study={study} lesson={active} onGo={()=>enterLesson(active,onNavigate)}/>}
      {!active && <p className="ln-soon">These lessons are coming soon. You can start now with lesson 1 of One God.</p>}
    </div>
    <div className="course-list">
      {sections.map(({section,items},index)=><section key={section} aria-labelledby={'course-part-'+index}>
        <div className="course-heading">
          <h2 id={'course-part-'+index}>{index===0 && section!=='Earlier lessons'?(items.some(i=>canOpenLesson(i.next.content.standardId))?'Up next':'Coming soon'):section||'More lessons'}</h2>
          {index===0 && <span>{done} of {domains.length} mastered</span>}
        </div>
        <ol start={items[0].domain.number}>
          {items.map(item=><CourseItem key={item.domain.id} item={item} onNavigate={onNavigate}/>)}
        </ol>
      </section>)}
    </div>
  </div></div>;
}

// "Sin, Human Fall, And The Need For New Birth" -> "Sin, human fall, and the need for new birth"
// would lose proper nouns, so only the small joining words are lowered.
const SMALL=new Set(['and','the','of','in','to','a','an','for','with','as','on','by','or','at','from']);
export function tidyTitle(t){return String(t).split(' ').map((w,i)=>i>0&&SMALL.has(w.toLowerCase())?w.toLowerCase():w).join(' ');}

export default function ClassroomEntrance({ onNavigate }) {
  const data=getLearningDashboard();
  function open(studyId){setActiveClassroomStudyId(studyId);onNavigate(ROUTES.CLASSROOM_STUDY);}
  const covered=new Set(data.standards.flatMap(s=>s.content.coveredStandards?.map(x=>x.id) || []));
  const courses=CURRICULUM_STUDIES.map((study)=>{
    const inStudy=data.standards.filter((s)=>s.content.studyId===study.id && !covered.has(s.content.standardId));
    // A domain's lesson is mastered when everything left to learn in it is mastered.
    const mastered=study.domains.filter((d)=>{const list=inStudy.filter((s)=>s.content.domainId===d.id);return list.length>0&&list.every((s)=>s.mastered);}).length;
    const started=inStudy.some((s)=>s.started);
    const ready=study.domains.filter((d)=>openToUsers(d.id+'.')).length;
    return {study,lessons:study.domains.length,mastered,started,ready};
  });
  const pool=data.standards.filter((s)=>!covered.has(s.content.standardId));
  const current=currentLesson(pool);
  const currentStudy=CURRICULUM_STUDIES.find((st)=>st.id===current?.content.studyId);
  function enterCurrent(){
    setActiveClassroomStudyId(currentStudy.id);
    setActiveClassroomStandardId(current.content.standardId);
    setActiveClassroomSessionPreset(current.preset);
    setClassroomEntryIntent(current.started?CLASSROOM_ENTRY_INTENTS.RESUME:CLASSROOM_ENTRY_INTENTS.DIRECT);
    onNavigate(ROUTES.CLASSROOM_LESSON);
  }
  const total=courses.reduce((n,c)=>n+c.lessons,0);
  const done=courses.reduce((n,c)=>n+c.mastered,0);
  return <div className="ld-page ld-nav-page pf-page ln-page study-door"><div className="ld-content">
    <header className="ld-header page-bar"><h1 className="page-bar-title">Lessons<PageTip page="lessons"/></h1></header>
    {current&&currentStudy&&<FeaturedLesson study={currentStudy} lesson={current} onGo={enterCurrent}/>}
    <section className="pf-section" aria-labelledby="ln-courses-title">
      <div className="ln-heading">
        <h2 id="ln-courses-title" className="pf-h">Courses</h2>
        <span className="ln-summary">{done} of {total} mastered</span>
      </div>
      <div className="ln-courses">
       <StudyRow/>
       {/* Under the lesson itself when that is the one they are on. */}
       {aloudOn()&&current?.content.standardId!==LESSON_ONE&&<button type="button" className="pf-row" onClick={openAloud}>
        <img className="course-art" alt="" src={practiceArt('Mark 12:29')?.src}/>
        <span className="pf-row-text"><strong>Lesson one, out loud <span className="mode-tag">Live</span></strong><small>Jeremiah teaches it. Just talk or listen.</small></span>
        <span className="pf-go" aria-hidden="true">›</span>
       </button>}
       {courses.map(({study,lessons,mastered,started,ready})=>{
        const cover=practiceArt(({OG:'Deuteronomy 6:4',NB:'John 3:5'})[study.id]);
        return <button type="button" className="pf-row" key={study.id} onClick={()=>open(study.id)}>
        {cover&&<img className="course-art" alt="" src={cover.src}/>} 
        <span className="pf-row-text"><strong>{study.title}</strong>
          <small>{!ready?'Coming soon':ready<lessons?`${ready} of ${lessons} lessons open`:`${lessons} lessons`}{mastered?` · ${mastered} mastered`:started?' · in progress':''}</small>{mastered>0&&<progress aria-label="Lessons mastered" max={lessons} value={mastered}/>}</span>
        <span className="pf-go" aria-hidden="true">›</span>
      </button>})}
      </div>
    </section>
  </div></div>;
}
