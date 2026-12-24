import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {getListen,hasAudio,keepGoing,listen,listenPlace,loadListenIndex,pauseListen,setKeepGoing,stopListen,subscribeListen,takeQueued} from './bibleListen.js';

export default function ListenBar({book,chapter,read,onFinished,onNext}){
 const l=useSyncExternalStore(subscribeListen,getListen,getListen);
 const [all,setAll]=useState(null);const [on,setOn]=useState(keepGoing);const [done,setDone]=useState('');
 const finish=useRef(null),carry=useRef(false);
 useEffect(()=>{let live=true;loadListenIndex().then(x=>{if(live)setAll(x);});return()=>{live=false;stopListen();};},[]);
 const times=hasAudio(all,book,chapter)?all[book][chapter]:null,mine=l.book===book&&l.chapter===chapter;
 // Always finish with what the page knows now, not when Listen was tapped.
 useEffect(()=>{finish.current=heard=>{
  if(heard){onFinished();setDone(`${book} ${chapter} is checked off.`);}
  if(on){carry.current=true;onNext();}
 };});
 const start=from=>listen({book,chapter,times,from,onDone:h=>finish.current(h)});
 useEffect(()=>{
  if(l.book&&!mine)stopListen(); // they turned to another chapter
  const from=times&&takeQueued(book,chapter);
  if(from)start(from);
  else if(carry.current&&times&&!mine){carry.current=false;start(1);}
  else if(!carry.current)setDone('');
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[book,chapter,times]);
 if(!times)return null;
 const place=!mine&&listenPlace(book,chapter);
 // Partway through and stopped: the way back to verse 1 takes the checkbox's place.
 const again=!(mine&&(l.playing||l.loading))&&(mine?l.verse:place?.verse)>1;
 return <div className={'bl-bar'+(mine&&l.playing?' is-playing':'')}>
  <button type="button" className="bl-play" onClick={()=>{setDone('');if(mine&&l.playing)pauseListen();else start();}}>
   <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor">{mine&&l.playing?<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>:<path d="M7 4.5v15l12-7.5z"/>}</svg>
   {mine&&l.playing?'Pause':mine&&l.loading?'Starting…':mine&&l.verse?'Keep listening':place?.verse>1?`From verse ${place.verse}`:read?'Listen again':'Listen'}
  </button>
  {again?<button type="button" className="bl-again" onClick={()=>{setDone('');start(1);}}><svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4v5h5M4.6 9A8 8 0 1 1 4 13"/></svg>Start over</button>
   :<label className="bl-keep"><input type="checkbox" checked={on} onChange={e=>{setOn(e.target.checked);setKeepGoing(e.target.checked);}}/>Next chapter too</label>}
  {(l.error||done)&&<p role="status">{l.error||done}</p>}
 </div>;
}
