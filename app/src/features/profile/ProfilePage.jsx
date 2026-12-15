import { ROUTES } from '../../app/routes';
import { getLearningDashboard } from '../../core/classroom/learningDashboard';
import { setClassroomEntryIntent, CLASSROOM_ENTRY_INTENTS } from '../../core/classroom/classroomEntryIntent';
import { setActiveClassroomStandardId, setActiveClassroomSessionPreset } from '../../core/classroom/classroomSessionData';
import '../home/LearningDashboard.css';
import VoiceFlameSwitch from '../live/VoiceFlameSwitch.jsx';
import { useState } from 'react';
import PageTip from '../../shared/layout/PageTip.jsx';
import { PAGE_TIPS, resetTips } from '../../core/pageTips';

export default function ProfilePage({ onNavigate }) {
  const data = getLearningDashboard();
  const active = data.active;
  const [tipsReset, setTipsReset] = useState(false);
  function resume() {
    setClassroomEntryIntent(active.started ? CLASSROOM_ENTRY_INTENTS.RESUME : CLASSROOM_ENTRY_INTENTS.DIRECT);
    setActiveClassroomStandardId(active.content.standardId);
    setActiveClassroomSessionPreset(active.preset);
    onNavigate(active.started ? ROUTES.CLASSROOM_STUDY : ROUTES.CLASSROOM);
  }
  return <div className="ld-page ld-nav-page"><div className="ld-content">
    <header className="ld-header page-bar"><h1 className="page-bar-title">Profile<PageTip page="profile"/></h1></header>
    <section className="ld-hero"><p className="ld-eyebrow">Your space</p><h1>Keep growing.</h1><p>Your learning stays with you in this browser. Return to your lesson whenever you are ready.</p></section>
    <section className="ld-feature"><p className="ld-eyebrow">{active.content.studyTitle}</p><h2>{active.content.standardTitle}</h2><p className="ld-muted">{active.started ? active.move?.title : 'Your first lesson is ready.'}</p><button type="button" className="ld-primary" onClick={resume}>{active.started ? 'Continue learning' : 'Begin learning'} <span>→</span></button></section>
    <section className="ld-bottom"><div><p className="ld-eyebrow">Your learning</p><div className="ld-stats"><div><strong>{data.mastered}</strong><span>Mastered</span></div><div><strong>{data.inProgress}</strong><span>In progress</span></div><div><strong>{data.reviewNeeded}</strong><span>To revisit</span></div></div><button type="button" className="ld-link" onClick={() => onNavigate(ROUTES.PROGRESS)}>View progress →</button></div><div className="ld-bible"><p className="ld-eyebrow">Reading</p><h3>Make room for Scripture.</h3><p>Your Bible reader remembers your last chapter.</p><button type="button" className="ld-link" onClick={() => onNavigate(ROUTES.BIBLE_SUPPORT)}>Open the Bible →</button></div></section>
    {/* Always-available guide (owner, Dec 15 2026). */}
    <section className="ld-howto" aria-labelledby="ld-howto-title"><p className="ld-eyebrow">Guide</p><h2 id="ld-howto-title">How it works</h2>
      {PAGE_TIPS.map((t) => <details key={t.id}><summary>{t.title}</summary><p>{t.text}</p></details>)}
      <button type="button" className="ld-link ld-howto-reset" onClick={() => { resetTips(); setTipsReset(true); }}>{tipsReset ? 'Tips will show again on each page ✓' : 'Show tips again on each page →'}</button>
    </section>
    <VoiceFlameSwitch />
  </div></div>;
}
