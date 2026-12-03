import {lazy,Suspense,useEffect,useState} from 'react';
import OG1EvaluationApp from './features/pilot/OG1EvaluationApp';
import {isStandalonePilot} from './features/pilot/standalonePilot';
import {isPracticeRoute} from './features/practice/practiceRoute';
import {isLiveMockRoute} from './features/live/liveRoute.js';
import AppShell from "./app/AppShell";

const PracticeWithJeremiah=lazy(()=>import('./features/practice/PracticeWithJeremiah.jsx'));
const JeremiahLiveMock=lazy(()=>import('./features/live/JeremiahLiveMock.jsx'));

export default function App() {
  // The pilot host is checked first and never shows the practice prototype.
  const pilot=isStandalonePilot();
  const [practice,setPractice]=useState(()=>!pilot&&isPracticeRoute());
  // Jeremiah Live mock screen: preview builds only (liveRoute.js), never the pilot host.
  const [liveMock,setLiveMock]=useState(()=>!pilot&&isLiveMockRoute());
  useEffect(()=>{
    if(pilot)return undefined;
    const sync=()=>{setPractice(isPracticeRoute());setLiveMock(isLiveMockRoute());};
    window.addEventListener('hashchange',sync);
    return ()=>window.removeEventListener('hashchange',sync);
  },[pilot]);
  if(pilot)return <OG1EvaluationApp/>;
  if(liveMock)return <Suspense fallback={null}><JeremiahLiveMock/></Suspense>;
  if(practice)return <Suspense fallback={null}><PracticeWithJeremiah/></Suspense>;
  return <AppShell />;
}
