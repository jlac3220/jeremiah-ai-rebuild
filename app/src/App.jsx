import {lazy,Suspense,useEffect,useState} from 'react';
import OG1EvaluationApp from './features/pilot/OG1EvaluationApp';
import {isStandalonePilot} from './features/pilot/standalonePilot';
import {isPracticeRoute} from './features/practice/practiceRoute';
import {isLiveMockRoute,isLiveVoiceRoute,isLiveTalkRoute,isLivePracticeRoute} from './features/live/liveRoute.js';
import AppShell from "./app/AppShell";
import RouteErrorBoundary from "./app/RouteErrorBoundary";
import BottomNav from './shared/layout/BottomNav';
import { PRACTICE_NAV_ID } from './shared/layout/navItems';
import LiveLauncher from './features/live/LiveLauncher';

const PracticeWithJeremiah=lazy(()=>import('./features/practice/PracticeWithJeremiah.jsx'));
const JeremiahLiveMock=lazy(()=>import('./features/live/JeremiahLiveMock.jsx'));
const JeremiahVoicePreview=lazy(()=>import('./features/live/JeremiahVoicePreview.jsx'));
const JeremiahRealtimeTalk=lazy(()=>import('./features/live/JeremiahRealtimeTalk.jsx'));
const JeremiahLivePractice=lazy(()=>import('./features/live/JeremiahLivePractice.jsx'));

export default function App() {
  // The pilot host is checked first and never shows the practice prototype.
  const pilot=isStandalonePilot();
  const [practice,setPractice]=useState(()=>!pilot&&isPracticeRoute());
  // Jeremiah Live mock screen: preview builds only (liveRoute.js), never the pilot host.
  const [liveMock,setLiveMock]=useState(()=>!pilot&&isLiveMockRoute());
  const [liveVoice,setLiveVoice]=useState(()=>!pilot&&isLiveVoiceRoute());
  const [liveTalk,setLiveTalk]=useState(()=>!pilot&&isLiveTalkRoute());
  const [livePractice,setLivePractice]=useState(()=>!pilot&&isLivePracticeRoute());
  useEffect(()=>{
    if(pilot)return undefined;
    const sync=()=>{setPractice(isPracticeRoute());setLiveMock(isLiveMockRoute());setLiveVoice(isLiveVoiceRoute());setLiveTalk(isLiveTalkRoute());setLivePractice(isLivePracticeRoute());};
    window.addEventListener('hashchange',sync);
    return ()=>window.removeEventListener('hashchange',sync);
  },[pilot]);
  if(pilot)return <OG1EvaluationApp/>;
  if(livePractice)return <RouteErrorBoundary key="live-practice" name="Jeremiah Live"><Suspense fallback={null}><JeremiahLivePractice/></Suspense></RouteErrorBoundary>;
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
      <LiveLauncher aboveNav />
    </div>
  );
  return <RouteErrorBoundary key="shell" name="Jeremiah"><AppShell /></RouteErrorBoundary>;
}
