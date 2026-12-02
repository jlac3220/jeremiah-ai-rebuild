import {lazy,Suspense,useEffect,useState} from 'react';
import OG1EvaluationApp from './features/pilot/OG1EvaluationApp';
import {isStandalonePilot} from './features/pilot/standalonePilot';
import {isPracticeRoute} from './features/practice/practiceRoute';
import AppShell from "./app/AppShell";

const PracticeWithJeremiah=lazy(()=>import('./features/practice/PracticeWithJeremiah.jsx'));

export default function App() {
  // The pilot host is checked first and never shows the practice prototype.
  const pilot=isStandalonePilot();
  const [practice,setPractice]=useState(()=>!pilot&&isPracticeRoute());
  useEffect(()=>{
    if(pilot)return undefined;
    const sync=()=>setPractice(isPracticeRoute());
    window.addEventListener('hashchange',sync);
    return ()=>window.removeEventListener('hashchange',sync);
  },[pilot]);
  if(pilot)return <OG1EvaluationApp/>;
  if(practice)return <Suspense fallback={null}><PracticeWithJeremiah/></Suspense>;
  return <AppShell />;
}
