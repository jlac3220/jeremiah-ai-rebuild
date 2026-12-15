import { ROUTES } from '../../app/routes';
import { getLearningDashboard } from '../../core/classroom/learningDashboard';
import { CURRICULUM_STUDIES } from '../../core/classroom/content/curriculumContent';
import { getActiveClassroomStandardId, getActiveClassroomStudyId, setActiveClassroomStudyId, setActiveClassroomStandardId, setActiveClassroomSessionPreset } from '../../core/classroom/classroomSessionData';
import { setClassroomEntryIntent, CLASSROOM_ENTRY_INTENTS } from '../../core/classroom/classroomEntryIntent';
import '../home/LearningDashboard.css';
import './ClassroomEntrance.css';
import './JeremiahClassroomTheme.css';
import '../profile/ProfilePage.css';
import PageTip from '../../shared/layout/PageTip.jsx';

export function ClassroomStudyRoom({ onNavigate }) {
  const data = getLearningDashboard();
  const study = CURRICULUM_STUDIES.find((s)=>s.id===getActiveClassroomStudyId()) || CURRICULUM_STUDIES[0];
  const grouped=data.standards.find(s=>s.content.standardId==='OG.1.LESSON.18');
  const covered=new Set(grouped?.content.coveredStandards.map(s=>s.id) || []);
  const lessons = data.standards.filter((s)=>s.content.studyId===study.id && !covered.has(s.content.standardId));
  const selected = lessons.find((s)=>s.content.standardId===getActiveClassroomStandardId());
  const active = selected || lessons.filter((s)=>s.started).sort((a,b)=>b.state.lastUpdatedAt-a.state.lastUpdatedAt)[0] || lessons[0];
  function enter(lesson) {
    setActiveClassroomStandardId(lesson.content.standardId);
    setActiveClassroomSessionPreset(lesson.preset);
    setClassroomEntryIntent(lesson.started ? CLASSROOM_ENTRY_INTENTS.RESUME : CLASSROOM_ENTRY_INTENTS.DIRECT);
    onNavigate(ROUTES.CLASSROOM_LESSON);
  }
  // One lesson per domain (owner, Dec 15 2026). A domain opens the lesson to
  // work on next: the one in progress, else the first not yet mastered.
  const domains=study.domains.map((domain)=>{
    const list=lessons.filter((s)=>s.content.domainId===domain.id);
    const mastered=list.length>0&&list.every((s)=>s.mastered);
    const started=list.some((s)=>s.started);
    const next=list.filter((s)=>s.started&&!s.mastered).sort((x,y)=>y.state.lastUpdatedAt-x.state.lastUpdatedAt)[0]||list.find((s)=>!s.mastered)||list[0];
    return {domain,next,mastered,started};
  }).filter((d)=>d.next);
  const done=domains.filter((d)=>d.mastered).length;
  // The card names the lesson (its domain), unless it is a written grouped lesson with its own title.
  const activeDomain=study.domains.find((d)=>d.id===active.content.domainId);
  const activeTitle=active.content.coveredStandards?active.content.standardTitle:tidyTitle(activeDomain?.title||active.content.standardTitle);
  const status=(d)=>d.mastered?'Mastered':d.started?'In progress':'Not started';
  // Same feel as Lessons home and Profile: navy bar, navy card, plain rows.
  return <div className="ld-page ld-nav-page pf-page ln-page ln-course"><div className="ld-content">
    <header className="ld-header page-bar"><h1 className="page-bar-title">{study.title}</h1></header>
    <button type="button" className="ln-back" onClick={()=>onNavigate(ROUTES.CLASSROOM)}>‹ All lessons</button>
    <section className="pf-hero" aria-labelledby="ln-next-title">
      <p className="pf-eyebrow">{active.mastered?'Revisit':active.started?'Your place is saved':'Begin here'}{activeDomain?` · Lesson ${activeDomain.number}`:''}</p>
      <h2 id="ln-next-title">{activeTitle}</h2>
      <p className="ln-hero-sub">{domains.length} lessons · {done} mastered</p>
      <button type="button" className="ln-go" onClick={()=>enter(active)}>{active.mastered?'Revisit lesson':active.started?'Continue your lesson':'Begin your lesson'} <span aria-hidden="true">→</span></button>
    </section>
    <section className="pf-section" aria-labelledby="ln-list-title">
      <h2 id="ln-list-title" className="pf-h">{domains.length} lessons</h2>
      {domains.map((d)=><button type="button" className={`pf-row ln-row${d.mastered?' is-done':''}`} key={d.domain.id} onClick={()=>enter(d.next)}>
        <span className="ln-num" aria-hidden="true">{d.mastered?'✓':String(d.domain.number).padStart(2,'0')}</span>
        <span className="pf-row-text"><strong>{tidyTitle(d.domain.title)}</strong><small>{status(d)}</small></span>
        <span className="pf-go" aria-hidden="true">›</span>
      </button>)}
    </section>
  </div></div>;
}

// "Sin, Human Fall, And The Need For New Birth" -> "Sin, human fall, and the need for new birth"
// would lose proper nouns, so only the small joining words are lowered.
const SMALL=new Set(['and','the','of','in','to','a','an','for','with','as','on','by','or','at','from']);
function tidyTitle(t){return String(t).split(' ').map((w,i)=>i>0&&SMALL.has(w.toLowerCase())?w.toLowerCase():w).join(' ');}

// Lessons home (owner, Dec 15 2026): the same feel as Profile and the other
// pages (navy bar, navy summary, plain rows), no photos, no Bible link, and
// one lesson per domain.
export default function ClassroomEntrance({ onNavigate }) {
  const data=getLearningDashboard();
  function open(studyId){setActiveClassroomStudyId(studyId);onNavigate(ROUTES.CLASSROOM_STUDY);}
  const covered=new Set(data.standards.flatMap(s=>s.content.coveredStandards?.map(x=>x.id) || []));
  const courses=CURRICULUM_STUDIES.map((study)=>{
    const inStudy=data.standards.filter((s)=>s.content.studyId===study.id && !covered.has(s.content.standardId));
    // A domain's lesson is mastered when everything left to learn in it is mastered.
    const mastered=study.domains.filter((d)=>{const list=inStudy.filter((s)=>s.content.domainId===d.id);return list.length>0&&list.every((s)=>s.mastered);}).length;
    const started=inStudy.some((s)=>s.started);
    return {study,lessons:study.domains.length,mastered,started};
  });
  const total=courses.reduce((n,c)=>n+c.lessons,0);
  const done=courses.reduce((n,c)=>n+c.mastered,0);
  return <div className="ld-page ld-nav-page pf-page ln-page"><div className="ld-content">
    <header className="ld-header page-bar"><h1 className="page-bar-title">Lessons<PageTip page="lessons"/></h1></header>
    <section className="pf-hero" aria-labelledby="ln-hero-title">
      <p className="pf-eyebrow">Your lessons</p>
      <h2 id="ln-hero-title">Know what you believe, and why.</h2>
      <dl className="pf-stats">
        <div><dt>{total===1?'Lesson':'Lessons'}</dt><dd>{total}</dd></div>
        <div><dt>Mastered</dt><dd>{done}</dd></div>
      </dl>
    </section>
    <section className="pf-section" aria-labelledby="ln-courses-title">
      <h2 id="ln-courses-title" className="pf-h">Choose a course</h2>
      {courses.map(({study,lessons,mastered,started})=><button type="button" className="pf-row" key={study.id} onClick={()=>open(study.id)}>
        <span className="pf-row-text"><strong>{study.title}</strong>
          <small>{lessons} {lessons===1?'lesson':'lessons'}{mastered?` · ${mastered} mastered`:started?' · in progress':''}</small></span>
        <span className="pf-go" aria-hidden="true">›</span>
      </button>)}
    </section>
  </div></div>;
}
