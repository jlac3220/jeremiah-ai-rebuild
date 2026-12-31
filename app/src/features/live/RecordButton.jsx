import {useEffect,useState,useSyncExternalStore} from 'react';
import {memberHere} from '../../account/member.js';
import {getRecorder,subscribeRecorder} from '../notes/sermonRecorder.js';
import {LIVE_MOCK_PREVIEW_BUILD} from './liveRoute.js';
import {getVoice,subscribeVoice} from './liveVoiceStore.js';
import {ownerHere} from './ownerPasskeyClient.js';
import {getThoughts,openThoughts,placeButton,subscribeThoughts} from './thoughts.js';
import './RecordThoughts.css';

// The red button (owner, Dec 31 2026: on the edge it was "in a weird place … kind of hard to
// use"). It has its own spot in the top bar of every screen, so it covers nothing and never
// moves. When they arrive, a label under it says what it's for, then goes away.
const AWAY=/^#\/?(tell-jeremiah|answerCheck|people|lesson-aloud|notes|talk)/;
let until=0; // the label shows once a visit, however many screens they open
export default function RecordButton({at}){
 const t=useSyncExternalStore(subscribeThoughts,getThoughts,getThoughts),voice=useSyncExternalStore(subscribeVoice,getVoice,getVoice),sermon=useSyncExternalStore(subscribeRecorder,getRecorder,getRecorder);
 useEffect(()=>at==='page'?undefined:placeButton(),[at]);
 if(!LIVE_MOCK_PREVIEW_BUILD||!(memberHere()||ownerHere())||!voice.ready||voice.live||sermon.recording||t.phase==='recording'||AWAY.test(window.location.hash))return null;
 return <Shown at={at} has={t.notes.length>0||t.writing>0}/>;
}
function Shown({at,has}){
 const [says,setSays]=useState(()=>!until||Date.now()<until);
 useEffect(()=>{until||=Date.now()+8000;const id=setTimeout(()=>setSays(false),Math.max(0,until-Date.now()));return()=>clearTimeout(id);},[]);
 return <button type="button" className={`rt-button rt-${at}`} aria-label={has?'Finish and send what you recorded':'Record what you think of the app'} onClick={()=>{until=1;setSays(false);openThoughts(true);}}>
  <i aria-hidden="true"/>{has&&<em aria-hidden="true">1</em>}{says&&<span aria-hidden="true">{has?'Finish and send':'Record what you think'}</span>}
 </button>;
}
