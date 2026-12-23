import {useEffect,useState,useSyncExternalStore} from 'react';
import {clearBibleReaderIntent,getBibleReaderIntent} from '../../core/bible/bibleReaderIntent.js';
import {getRecorder,subscribeRecorder} from './sermonRecorder.js';
import {clock} from './sermonNotes.js';
import './NotesPage.css';

// While a sermon records, every other page shows the way back to it. A verse
// opened from a note gets the same way back.
export default function RecordingPill(){
 const r=useSyncExternalStore(subscribeRecorder,getRecorder,getRecorder);
 const [hash,setHash]=useState(()=>window.location.hash);
 useEffect(()=>{const f=()=>setHash(window.location.hash);window.addEventListener('hashchange',f);return()=>window.removeEventListener('hashchange',f);},[]);
 const page=hash.replace(/^#\/?/,'');
 if(page==='notes')return null;
 if(!r.recording)return page==='bibleSupport'&&getBibleReaderIntent()?.returnRoute==='notes'?<button type="button" className="nt-pill" onClick={()=>{clearBibleReaderIntent();window.location.hash='notes';}}>‹ Back to your notes</button>:null;
 return <button type="button" className="nt-pill" onClick={()=>{window.location.hash='notes';}} aria-label="Recording a sermon. Go back to it."><i/>Recording {clock(r.ms)}</button>;
}
