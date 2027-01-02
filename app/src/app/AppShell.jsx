import { lazy, Suspense, useEffect, useState } from 'react';
import AppRouter from './AppRouter';
import { MAIN_NAV_ROUTES, ROUTES } from './routes';
import { LIVE_MOCK_PREVIEW_BUILD } from '../features/live/liveRoute.js';
import BottomNav from '../shared/layout/BottomNav';
import { PRACTICE_NAV_ID } from '../shared/layout/navItems';
import { clearBibleReaderIntent } from '../core/bible/bibleReaderIntent';
import { getLearningDashboard } from '../core/classroom/learningDashboard';
import { setActiveClassroomStandardId, setActiveClassroomSessionPreset } from '../core/classroom/classroomSessionData';
import { setClassroomEntryIntent, CLASSROOM_ENTRY_INTENTS } from '../core/classroom/classroomEntryIntent';
import { applyClassroomTestEntry } from './applyClassroomTestEntry';
const CreditNotice = LIVE_MOCK_PREVIEW_BUILD ? lazy(() => import('../features/live/CreditNotice.jsx')) : null;
const NewSermons = LIVE_MOCK_PREVIEW_BUILD ? lazy(() => import('../features/extract/NewSermons.jsx')) : null;
function readRoute() {
  const route = window.location.hash.slice(1).replace(/^(answerCheck)\/.*/, '$1'); // each owner tool has its own page
  return [...MAIN_NAV_ROUTES, ...(LIVE_MOCK_PREVIEW_BUILD ? [ROUTES.NOTES, ROUTES.ANSWER_CHECK, ROUTES.PEOPLE, ROUTES.TEACH, ROUTES.EXTRACT, ROUTES.LIBRARY] : []), ROUTES.CLASSROOM_STUDY, ROUTES.CLASSROOM_LESSON, ROUTES.PILOT, ROUTES.PILOT_FEEDBACK].includes(route) ? route : ROUTES.HOME;
}
export default function AppShell() {
  // Preview-only ?classroomTest=1#lesson: applied once on load, before Classroom reads its session.
  const [entry] = useState(() => { const route = readRoute(); return { route, testMode: applyClassroomTestEntry(route) }; });
  const [currentRoute, setCurrentRoute] = useState(entry.route);
  useEffect(() => {
    function syncRoute() { setCurrentRoute(readRoute()); window.scrollTo(0, 0); }
    window.addEventListener('hashchange', syncRoute);
    return () => window.removeEventListener('hashchange', syncRoute);
  }, []);
  function navigate(route) {
    if (route === currentRoute) return;
    // A reader opened from the main navigation is independent of a lesson link.
    if (currentRoute === ROUTES.BIBLE_SUPPORT && route !== ROUTES.CLASSROOM_LESSON) clearBibleReaderIntent();
    window.location.hash = route;
    setCurrentRoute(route);
    window.scrollTo(0, 0);
  }
  function navigateFromNav(route) {
    // Practice lives outside the shell (App.jsx); the hash switches to it.
    if (route === PRACTICE_NAV_ID) { window.location.hash = PRACTICE_NAV_ID; return; }
    if (route === ROUTES.BIBLE_SUPPORT) clearBibleReaderIntent();
    if (route === ROUTES.CLASSROOM) {
      const active = getLearningDashboard().active;
      setActiveClassroomStandardId(active.content.standardId);
      setActiveClassroomSessionPreset(active.preset);
      setClassroomEntryIntent(active.started ? CLASSROOM_ENTRY_INTENTS.RESUME : CLASSROOM_ENTRY_INTENTS.DIRECT);
    }
    navigate(route);
  }
  const showBottomNav = MAIN_NAV_ROUTES.includes(currentRoute) || currentRoute === ROUTES.CLASSROOM_STUDY || currentRoute === ROUTES.NOTES || currentRoute === ROUTES.ANSWER_CHECK || currentRoute === ROUTES.PEOPLE || currentRoute === ROUTES.TEACH || currentRoute === ROUTES.EXTRACT || currentRoute === ROUTES.LIBRARY;
  return <div className={showBottomNav ? "app-shell brand-surface" : "app-shell"}><a className="brand-skip" href="#main-content" onClick={(event) => { event.preventDefault(); document.getElementById('main-content')?.focus(); }}>Skip to main content</a><main id="main-content" tabIndex={-1} className={showBottomNav ? 'app-main has-nav' : 'app-main'}><AppRouter currentRoute={currentRoute} onNavigate={navigate} /></main>{entry.testMode && <ClassroomTestBadge />}{CreditNotice && <Suspense fallback={null}><CreditNotice /></Suspense>}{NewSermons && showBottomNav && currentRoute !== ROUTES.EXTRACT && <Suspense fallback={null}><NewSermons /></Suspense>}{showBottomNav && <BottomNav currentRoute={currentRoute === ROUTES.CLASSROOM_STUDY ? ROUTES.CLASSROOM : currentRoute === ROUTES.NOTES || currentRoute === ROUTES.ANSWER_CHECK || currentRoute === ROUTES.TEACH || currentRoute === ROUTES.EXTRACT || currentRoute === ROUTES.LIBRARY ? ROUTES.PROFILE : currentRoute} onNavigate={navigateFromNav} />}</div>;
}

function ClassroomTestBadge() {
  return <div role="note" data-classroom-test-badge style={{ position: 'fixed', left: 8, bottom: 8, zIndex: 9999, display: 'flex', gap: 8, alignItems: 'center', padding: '3px 10px', borderRadius: 999, background: '#7c2d12', color: '#fff', font: '600 11px/1.4 system-ui, sans-serif', boxShadow: '0 2px 8px rgba(0,0,0,.25)', maxWidth: 'calc(100vw - 16px)' }}>
    <span title="Preview only. Test progress is kept apart from real progress; pilot milestones and feedback are not sent.">Test mode</span>
    <a href="?classroomTest=0#home" style={{ color: '#fed7aa' }}>Exit</a>
  </div>;
}
