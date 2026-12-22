import { lessonTitle } from '../../core/classroom/courseGuide.js';
import SectionMark from '../../shared/layout/SectionMark.jsx';
import {FamilyContext} from '../../account/FamilyContext.js';
import {Portrait} from '../../account/Portrait.jsx';
import {learnerStorage} from '../../account/learnerStorage.js';
import { useState,useContext } from 'react';
import { ROUTES } from '../../app/routes';
import { getLearningDashboard } from '../../core/classroom/learningDashboard';
import { setClassroomEntryIntent, CLASSROOM_ENTRY_INTENTS } from '../../core/classroom/classroomEntryIntent';
import { setActiveClassroomStandardId, setActiveClassroomSessionPreset } from '../../core/classroom/classroomSessionData';
import { loadLedger, learnedEntries, masteredEntries } from '../../core/practice/masteryEvidence';
import { PRACTICE_NAV_ID } from '../../shared/layout/navItems';
import { BIBLE_BOOKS } from '../../core/bible/bibleCatalog';
import { loadReading, totals, streak, askOpenTracker } from '../../core/bible/bibleReading';
import { practiceEnabled } from '../practice/practiceRoute';
import { PAGE_TIPS, resetTips } from '../../core/pageTips';
import PageTip from '../../shared/layout/PageTip.jsx';
import VoiceFlameSwitch from '../live/VoiceFlameSwitch.jsx';
import '../home/LearningDashboard.css';
import './ProfilePage.css';

// Profile (owner, Dec 15 2026: "work on profile"). Everything the person has
// done across the app, not only lessons: some people may never do lessons.
const BIBLE_LAST_KEY = 'jeremiah-bible-reader-last';
const store = () => { try { return learnerStorage(); } catch { return null; } };
const readJson = (key) => { try { return JSON.parse(store()?.getItem(key) || 'null'); } catch { return null; } };

const Chevron = () => <span className="pf-go" aria-hidden="true">›</span>;

export default function ProfilePage({ onNavigate }) {
  const family = useContext(FamilyContext);
  const data = getLearningDashboard();
  const active = data.active;
  const withPractice = practiceEnabled();
  const ledger = withPractice ? loadLedger(store()) : null;
  const learned = ledger ? learnedEntries(ledger).length : 0;
  const mastered = ledger ? masteredEntries(ledger).length : 0;
  const bible = readJson(BIBLE_LAST_KEY);
  const lastRead = bible?.book && bible?.chapter ? `${bible.book} ${bible.chapter}` : null;
  const reading = loadReading();
  const readTotals = totals(reading, BIBLE_BOOKS);
  const readStreak = streak(reading);
  const [tipsReset, setTipsReset] = useState(false);

  function openLesson() {
    setClassroomEntryIntent(active.started ? CLASSROOM_ENTRY_INTENTS.RESUME : CLASSROOM_ENTRY_INTENTS.DIRECT);
    setActiveClassroomStandardId(active.content.standardId);
    setActiveClassroomSessionPreset(active.preset);
    onNavigate(active.started ? ROUTES.CLASSROOM_STUDY : ROUTES.CLASSROOM);
  }

  const stats = [
    withPractice && { n: learned, label: learned === 1 ? 'Verse learned' : 'Verses learned' },
    { n: data.mastered, label: data.mastered === 1 ? 'Lesson mastered' : 'Lessons mastered' },
    { n: lastRead || '—', label: 'Last read', text: true },
  ].filter(Boolean);

  return <div className="ld-page ld-nav-page pf-page"><div className="ld-content">
    <header className="ld-header page-bar"><h1 className="page-bar-title">Profile<PageTip page="profile"/></h1></header>

    {family ? <section className="jf-current">
      <Portrait person={family.active}/>
      <div><strong>{family.active.name}</strong><small role="status">{family.status}</small></div>
      <button onClick={family.switchProfile}>Switch profile</button>
    </section> : new URLSearchParams(location.search).get('guest')==='1' && <a className="pf-row" href="/?account=1">Sign in or create an account</a>}
    <section className="pf-hero" aria-labelledby="pf-hero-title">
      <p className="pf-eyebrow">Your space</p>
      <h2 id="pf-hero-title">Keep growing.</h2>
      <dl className="pf-stats">
        {stats.map((s) => <div key={s.label} className={s.text ? 'is-text' : ''}><dt>{s.label}</dt><dd>{s.n}</dd></div>)}
      </dl>
    </section>

    <section className="pf-section" aria-labelledby="pf-learning-title">
      <h2 id="pf-learning-title" className="pf-h">Your learning</h2>
      {withPractice && <button type="button" className="pf-row" onClick={() => onNavigate(PRACTICE_NAV_ID)}>
        <SectionMark kind="practice" />
        <span className="pf-row-text"><strong>Practice</strong>
          <small>{learned ? `${learned} ${learned === 1 ? 'verse' : 'verses'} learned${mastered ? ` · ${mastered} mastered` : ''}` : 'Hide the Word in your heart'}</small></span>
        <Chevron/>
      </button>}
      {active && <button type="button" className="pf-row" onClick={openLesson}>
        <SectionMark kind="lesson" />
        <span className="pf-row-text"><strong>Lessons</strong>
          <small>{active.started ? `Continue: ${lessonTitle(active.content)}` : `Start with ${lessonTitle(active.content)}`}</small></span>
        <Chevron/>
      </button>}
      <button type="button" className="pf-row" onClick={() => onNavigate(ROUTES.PROGRESS)}>
        <SectionMark kind="progress" />
        <span className="pf-row-text"><strong>Lesson progress</strong>
          <small>{data.mastered} mastered · {data.inProgress} in progress · {data.reviewNeeded} to revisit</small></span>
        <Chevron/>
      </button>
      <button type="button" className="pf-row" onClick={() => onNavigate(ROUTES.BIBLE_SUPPORT)}>
        <SectionMark kind="bible" />
        <span className="pf-row-text"><strong>Bible</strong>
          <small>{lastRead ? `Pick up at ${lastRead}` : 'Start reading the King James Bible'}</small></span>
        <Chevron/>
      </button>
      <button type="button" className="pf-row" onClick={() => { askOpenTracker(); onNavigate(ROUTES.BIBLE_SUPPORT); }}>
        <SectionMark kind="tracker" />
        <span className="pf-row-text"><strong>Reading tracker</strong>
          <small>{readTotals.read ? `${readTotals.read} of ${readTotals.total.toLocaleString('en-US')} chapters read${readStreak ? ` · ${readStreak}-day streak` : ''}` : 'Mark chapters as you read and pick a plan'}</small></span>
        <Chevron/>
      </button>
    </section>

    {/* Always-available guide (owner, Dec 15 2026). */}
    <section className="pf-section ld-howto" aria-labelledby="ld-howto-title">
      <h2 id="ld-howto-title" className="pf-h">How it works</h2>
      {PAGE_TIPS.map((t) => <details key={t.id}><summary>{t.title}</summary><p>{t.text}</p></details>)}
      <button type="button" className="ld-link ld-howto-reset" onClick={() => { resetTips(); setTipsReset(true); }}>{tipsReset ? 'Tips will show again on each page ✓' : 'Show tips again on each page →'}</button>
    </section>

    <section className="pf-section pf-settings" aria-label="Settings">
      <VoiceFlameSwitch />
    </section>

    <p className="pf-privacy">Your progress is kept in this browser on this device. Clearing your browser data removes it.</p>
  </div></div>;
}
