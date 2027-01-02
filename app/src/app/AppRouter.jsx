import { lessonTitle } from '../core/classroom/courseGuide.js';
import { lazy, Suspense, useEffect } from "react";
import { noteActivity } from "../core/lastActivity";
import { getLearningDashboard } from "../core/classroom/learningDashboard";
import { ROUTES } from "./routes";
import HomePage from "../features/home/HomePage";
import ClassroomEntrance, { ClassroomStudyRoom } from "../features/classroom/ClassroomEntrance";
import ClassroomPage from "../features/classroom/ClassroomPage";
import ProgressPage from "../features/progress/ProgressPage";
import ProfilePage from "../features/profile/ProfilePage";
const People = lazy(() => import("../features/live/People.jsx"));
const TeachPage = lazy(() => import("../features/teach/TeachPage.jsx"));
const LibraryPage = lazy(() => import("../features/library/LibraryPage.jsx"));
const ExtractPage = lazy(() => import("../features/extract/ExtractPage.jsx"));
const AnswerCheck = lazy(() => import("../features/live/AnswerCheck.jsx"));
const NotesPage = lazy(() => import("../features/notes/NotesPage.jsx"));
import BibleSupportPage from "../features/bible-support/BibleSupportPage";
import AskJeremiahPage from "../features/ask-jeremiah/AskJeremiahPage";
import OG1PilotLanding from "../features/pilot/OG1PilotLanding";
import OG1PilotSurvey from "../features/pilot/OG1PilotSurvey";

// Home's "back to" line remembers the lesson that was opened (owner, Dec 14 2026).
function NoteLessonActivity() {
  useEffect(() => {
    try {
      const c = getLearningDashboard().active?.content;
      if (c?.standardId) noteActivity({ kind: "lesson", label: lessonTitle(c) });
    } catch { /* optional */ }
  }, []);
  return null;
}

function Placeholder({ title }) {
  return (
    <div style={{ padding: "24px" }}>
      <h1 style={{ margin: 0, fontSize: "1.5rem" }}>{title}</h1>
    </div>
  );
}

export default function AppRouter({ currentRoute, onNavigate }) {
  switch (currentRoute) {
    case ROUTES.STARTUP:
      return <Placeholder title="Startup" />;

    case ROUTES.LOGIN:
      return <Placeholder title="Login" />;

    case ROUTES.PROFILE_SELECT:
      return <Placeholder title="Profile Select" />;

    case ROUTES.CLASSROOM:
      return <ClassroomEntrance onNavigate={onNavigate} />;

    case ROUTES.CLASSROOM_STUDY:
      return <ClassroomStudyRoom onNavigate={onNavigate} />;

    case ROUTES.CLASSROOM_LESSON:
      return <><NoteLessonActivity /><ClassroomPage onNavigate={onNavigate} /></>;

    case ROUTES.PROGRESS:
      return <ProgressPage onNavigate={onNavigate} />;

    case ROUTES.PROFILE:
      return <ProfilePage onNavigate={onNavigate} />;

    // Sermon recordings and their notes (owner, Dec 22 2026), opened from Profile.
    // Owner's check of all his answers at once (Dec 23 2026), opened from Profile.
    case ROUTES.PEOPLE:
      return <Suspense fallback={null}><People onBack={() => onNavigate(ROUTES.PROFILE)} /></Suspense>;
    case ROUTES.TEACH:
      return <Suspense fallback={null}><TeachPage onBack={() => onNavigate(ROUTES.PROFILE)} /></Suspense>;
    case ROUTES.LIBRARY:
      return <Suspense fallback={null}><LibraryPage onNavigate={onNavigate} /></Suspense>;
    case ROUTES.EXTRACT:
      return <Suspense fallback={null}><ExtractPage onNavigate={onNavigate} /></Suspense>;
    case ROUTES.ANSWER_CHECK:
      return <Suspense fallback={null}><AnswerCheck onBack={() => onNavigate(ROUTES.PROFILE)} /></Suspense>;

    case ROUTES.NOTES:
      return <Suspense fallback={null}><NotesPage onNavigate={onNavigate} /></Suspense>;

    case ROUTES.BIBLE_SUPPORT:
      return <BibleSupportPage onNavigate={onNavigate} />;

    case ROUTES.ASK_JEREMIAH:
      return <AskJeremiahPage onNavigate={onNavigate} />;

    case ROUTES.PILOT:
      return <OG1PilotLanding onNavigate={onNavigate}/>;

    case ROUTES.PILOT_FEEDBACK:
      return <OG1PilotSurvey completed={false} onDone={()=>onNavigate(ROUTES.PILOT)}/>;

    case ROUTES.HOME:
    default:
      return <HomePage onNavigate={onNavigate} />;
  }
}