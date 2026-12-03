import {lazy,Suspense,useEffect,useState} from 'react';
import OG1EvaluationApp from './features/pilot/OG1EvaluationApp';
import {isStandalonePilot} from './features/pilot/standalonePilot';
import {isPracticeRoute} from './features/practice/practiceRoute';
import {isLiveMockRoute,isLiveVoiceRoute} from './features/live/liveRoute.js';
import AppShell from "./app/AppShell";
import RouteErrorBoundary from "./app/RouteErrorBoundary";
import PreviewSwitch from "./app/PreviewSwitch";

const PracticeWithJeremiah=lazy(()=>import('./features/practice/PracticeWithJeremiah.jsx'));
const JeremiahLiveMock=lazy(()=>import('./features/live/JeremiahLiveMock.jsx'));
const JeremiahVoicePreview=lazy(()=>import('./features/live/JeremiahVoicePreview.jsx'));

export default function App() {
  // The pilot host is checked first and never shows the practice prototype.
  const pilot=isStandalonePilot();
  const [practice,setPractice]=useState(()=>!pilot&&isPracticeRoute());
  // Jeremiah Live mock screen: preview builds only (liveRoute.js), never the pilot host.
  const [liveMock,setLiveMock]=useState(()=>!pilot&&isLiveMockRoute());
  const [liveVoice,setLiveVoice]=useState(()=>!pilot&&isLiveVoiceRoute());
  useEffect(()=>{
    if(pilot)return undefined;
    const sync=()=>{setPractice(isPracticeRoute());setLiveMock(isLiveMockRoute());setLiveVoice(isLiveVoiceRoute());};
    window.addEventListener('hashchange',sync);
    return ()=>window.removeEventListener('hashchange',sync);
  },[pilot]);
  if(pilot)return <OG1EvaluationApp/>;
  if(liveVoice)return <RouteErrorBoundary key="live-voice" name="Jeremiah Live"><Suspense fallback={null}><JeremiahVoicePreview/></Suspense></RouteErrorBoundary>;
  if(liveMock)return <RouteErrorBoundary key="live-mock" name="Jeremiah Live"><Suspense fallback={null}><JeremiahLiveMock/></Suspense></RouteErrorBoundary>;
  if(practice)return <><PreviewSwitch current="practice"/><RouteErrorBoundary key="practice" name="Practice"><Suspense fallback={null}><PracticeWithJeremiah/></Suspense></RouteErrorBoundary></>;
  return <RouteErrorBoundary key="shell" name="Jeremiah"><AppShell /></RouteErrorBoundary>;
}
