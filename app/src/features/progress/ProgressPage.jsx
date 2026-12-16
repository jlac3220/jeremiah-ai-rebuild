import { getLearningDashboard } from '../../core/classroom/learningDashboard';
import { CURRICULUM_STUDIES } from '../../core/classroom/content/curriculumContent';
import { LessonCard, LessonRows, courseDomains, currentLesson, enterLesson, lessonPool } from '../classroom/ClassroomEntrance.jsx';
import '../home/LearningDashboard.css';
import '../profile/ProfilePage.css';
import '../practice/PracticeMemory.css';
import '../classroom/JeremiahClassroomTheme.css';

// Progress (owner, Dec 15 2026: "Scan the whole app" for the Practice verse
// card): the lesson to continue on the verse card, then every course with one
// lesson per domain and its status. Replaces the list of all 126 standards.
export default function ProgressPage({ onNavigate }) {
  const data = getLearningDashboard();
  const pool = lessonPool(data);
  const current = currentLesson(pool);
  const currentStudy = CURRICULUM_STUDIES.find((s) => s.id === current?.content.studyId);
  const courses = CURRICULUM_STUDIES.map((study) => ({ study, domains: courseDomains(study, pool) }));
  const all = courses.flatMap((c) => c.domains);
  const mastered = all.filter((d) => d.mastered).length;
  const inProgress = all.filter((d) => d.started && !d.mastered).length;
  const open = (lesson) => enterLesson(lesson, onNavigate);
  return <div className="ld-page ld-nav-page pf-page ln-page"><div className="ld-content">
    <header className="ld-header page-bar"><h1 className="page-bar-title">Progress</h1></header>
    {current && currentStudy && <LessonCard study={currentStudy} lesson={current} eyebrow={current.started ? 'Continue' : 'Begin here'} onGo={() => open(current)} />}
    <p className="ln-summary">{all.length} lessons · {mastered} mastered · {inProgress} in progress</p>
    {courses.map(({ study, domains }) => <section className="pf-section" key={study.id} aria-labelledby={`pg-${study.id}`}>
      <h2 id={`pg-${study.id}`} className="pf-h">{study.title} · {domains.filter((d) => d.mastered).length} of {domains.length} mastered</h2>
      <LessonRows domains={domains} onPick={open} />
    </section>)}
    <p className="pf-privacy">Progress is saved in this browser.</p>
  </div></div>;
}
