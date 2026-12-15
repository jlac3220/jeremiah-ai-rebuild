import BrandLogo from '../../shared/brand/BrandLogo';
import { useState } from 'react';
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
  const [query,setQuery] = useState('');
  const needle = query.toLowerCase().trim();
  function enter(lesson) {
    setActiveClassroomStandardId(lesson.content.standardId);
    setActiveClassroomSessionPreset(lesson.preset);
    setClassroomEntryIntent(lesson.started ? CLASSROOM_ENTRY_INTENTS.RESUME : CLASSROOM_ENTRY_INTENTS.DIRECT);
    onNavigate(ROUTES.CLASSROOM_LESSON);
  }
  const visible = lessons.filter((s)=>!needle || `${s.content.standardTitle} ${s.content.standardId} ${s.content.coveredStandards?.map(x=>x.id).join(" ") || ""} ${s.content.truthStatement}`.toLowerCase().includes(needle));
  return <div className="ld-page ce-page"><div className="ld-content">
    <header className="ld-header"><BrandLogo /><button type="button" className="ld-link" onClick={()=>onNavigate(ROUTES.CLASSROOM)}>← All rooms</button></header>
    <section className="ld-hero"><p className="ld-eyebrow">Study room · {study.domains.length} domains · {lessons.length} lessons</p><h1>{study.title}</h1><p>{study.id==='OG'?'Follow the identity and revelation of the one God through Scripture, from Israel’s confession to the apostolic witness to Jesus Christ.':'Follow the apostolic doctrine of salvation, from the human need for rescue to repentance, baptism, Spirit reception, and transformed life.'}</p></section>
    <section className="ld-feature ce-feature"><div><span className="ld-eyebrow">{active.started?'Your place is saved':'Begin here'}</span><h2>{active.content.standardTitle}</h2><p className="ld-muted">{active.started?active.move?.title:'Read the Scripture. Build understanding. Learn to explain the truth.'}</p></div><button type="button" className="ld-primary" onClick={()=>enter(active)}>{active.mastered?'Revisit lesson':active.started?'Continue your lesson':'Begin your lesson'} →</button></section>
    <section className="ce-catalog"><div className="ce-catalog-heading"><div><p className="ld-eyebrow">The learning path</p><h2>Explore this room</h2></div><label>Find a lesson<input type="search" value={query} onChange={(e)=>setQuery(e.target.value)} placeholder="Search lessons or Scripture themes" /></label></div>
      {visible.length===0 && <p className="ld-muted" role="status">No lessons match that search.</p>}
      {study.domains.map((domain)=>{const list=visible.filter((s)=>s.content.domainId===domain.id);if(!list.length)return null;return <details className="ce-domain" key={domain.id} open={needle?true:undefined}><summary><span>{String(domain.number).padStart(2,'0')}</span><div><strong>{domain.title}</strong><small>{list.length} lessons · {list.filter((s)=>s.mastered).length} mastered</small></div><i aria-hidden="true">+</i></summary><div className="ce-domain-lessons">{list.map((lesson)=><button type="button" key={lesson.content.standardId} onClick={()=>enter(lesson)}><span><small>{lesson.content.coveredStandards?`${lesson.content.coveredStandards.length} connected standards · Show me / Guide me / Let me try`:lesson.content.standardId}</small><strong>{lesson.content.standardTitle}</strong></span><em>{lesson.mastered?'Mastered':lesson.started?`${lesson.percent}% · Continue`:'Begin'} →</em></button>)}</div></details>;})}
    </section>
  </div></div>;
}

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
