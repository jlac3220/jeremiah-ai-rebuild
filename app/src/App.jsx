import {lazy,Suspense,useEffect,useState} from 'react';
import OG1EvaluationApp from './features/pilot/OG1EvaluationApp';
import {isStandalonePilot} from './features/pilot/standalonePilot';
import {isPracticeRoute} from './features/practice/practiceRoute';
import AppShell from "./app/AppShell";
import RouteErrorBoundary from "./app/RouteErrorBoundary";
import BottomNav from './shared/layout/BottomNav';
import { PRACTICE_NAV_ID } from './shared/layout/navItems';
import {isLiveMockRoute,isLiveVoiceRoute,isLiveTalkRoute,isLessonAloudRoute,isTellRoute,isRetiredPracticeRoute,LIVE_MOCK_PREVIEW_BUILD} from './features/live/liveRoute.js';

const PracticeWithJeremiah=lazy(()=>import('./features/practice/PracticeWithJeremiah.jsx'));
const JeremiahLiveMock=lazy(()=>import('./features/live/JeremiahLiveMock.jsx'));
const JeremiahVoicePreview=lazy(()=>import('./features/live/JeremiahVoicePreview.jsx'));
const JeremiahRealtimeTalk=lazy(()=>import('./features/live/JeremiahRealtimeTalk.jsx'));
// The Jeremiah flame's call: preview builds only, so production never loads it.
const LessonAloud=lazy(()=>import('./features/live/LessonAloud.jsx'));
const TellJeremiah=lazy(()=>import('./features/live/TellJeremiah.jsx'));
const ModeSheet=lazy(()=>import('./features/live/ModeSheet.jsx'));
const RecordingPill=lazy(()=>import('./features/notes/RecordingPill.jsx'));
const RecordThoughts=lazy(()=>import('./features/live/RecordThoughts.jsx'));
const LiveVoiceController=lazy(()=>import('./features/live/LiveVoiceController.jsx'));

export default function App() {
  // The pilot host is checked first and never shows the practice prototype.
  const pilot=isStandalonePilot();
  const [practice,setPractice]=useState(()=>!pilot&&isPracticeRoute());
  // Jeremiah Live mock screen: preview builds only (liveRoute.js), never the pilot host.
  const [liveMock,setLiveMock]=useState(()=>!pilot&&isLiveMockRoute());
  const [liveVoice,setLiveVoice]=useState(()=>!pilot&&isLiveVoiceRoute());
  const [liveTalk,setLiveTalk]=useState(()=>!pilot&&isLiveTalkRoute());
  const [aloud,setAloud]=useState(()=>!pilot&&isLessonAloudRoute());
  const [tell,setTell]=useState(()=>!pilot&&isTellRoute());
  useEffect(()=>{
    if(pilot)return undefined;
    const sync=()=>{if(isRetiredPracticeRoute()){window.location.replace('#practice');return;}setPractice(isPracticeRoute());setLiveMock(isLiveMockRoute());setLiveVoice(isLiveVoiceRoute());setLiveTalk(isLiveTalkRoute());setAloud(isLessonAloudRoute());setTell(isTellRoute());};
    if(isRetiredPracticeRoute())sync();
    window.addEventListener('hashchange',sync);
    return ()=>window.removeEventListener('hashchange',sync);
  },[pilot]);
  if(pilot)return <OG1EvaluationApp/>;
  return <><AppScreen practice={practice} liveMock={liveMock} liveVoice={liveVoice} liveTalk={liveTalk} aloud={aloud} tell={tell}/>{LIVE_MOCK_PREVIEW_BUILD&&<Suspense fallback={null}><LiveVoiceController/><ModeSheet/><RecordingPill/><RecordThoughts/></Suspense>}</>;
}

// One screen at a time; the Jeremiah flame's call (LiveVoiceController) stays
// mounted beside it, so it keeps going as you move around.
function AppScreen({practice,liveMock,liveVoice,liveTalk,aloud,tell}){
  if(tell)return <div className="app-shell brand-surface"><div className="app-main has-nav"><RouteErrorBoundary key="tell-jeremiah" name="Feedback"><Suspense fallback={null}><TellJeremiah/></Suspense></RouteErrorBoundary></div>
    <BottomNav currentRoute="profile" onNavigate={route=>{window.location.hash=route;window.scrollTo(0,0);}}/></div>;
  if(aloud)return <div className="app-shell brand-surface"><div className="app-main has-nav"><RouteErrorBoundary key="lesson-aloud" name="Lesson"><Suspense fallback={null}><LessonAloud/></Suspense></RouteErrorBoundary></div>
    <BottomNav currentRoute="classroom" onNavigate={route=>{window.location.hash=route;window.scrollTo(0,0);}}/></div>;
  if(liveTalk)return <RouteErrorBoundary key="live-talk" name="Jeremiah Live"><Suspense fallback={null}><JeremiahRealtimeTalk/></Suspense></RouteErrorBoundary>;
  if(liveVoice)return <RouteErrorBoundary key="live-voice" name="Jeremiah Live"><Suspense fallback={null}><JeremiahVoicePreview/></Suspense></RouteErrorBoundary>;
  if(liveMock)return <RouteErrorBoundary key="live-mock" name="Jeremiah Live"><Suspense fallback={null}><JeremiahLiveMock/></Suspense></RouteErrorBoundary>;
  if (practice) return (
    <div className="app-shell brand-surface">
      <div className="app-main has-nav">
        <RouteErrorBoundary key="practice" name="Practice">
          <Suspense fallback={null}><PracticeWithJeremiah /></Suspense>
        </RouteErrorBoundary>
      </div>
      <BottomNav currentRoute={PRACTICE_NAV_ID} onNavigate={(route) => {
        if (route !== PRACTICE_NAV_ID) {
          window.location.hash = route;
          window.scrollTo(0, 0);
        }
      }} />
    </div>
  );
  return <RouteErrorBoundary key="shell" name="Jeremiah"><AppShell /></RouteErrorBoundary>;
}
