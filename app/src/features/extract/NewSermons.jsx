import {useEffect,useState} from 'react';
import {ownerHere} from '../live/ownerPasskeyClient.js';
import {checkFollows} from './extractJob.js';
import './NewSermons.css';
// "I'd like an alert when you find new content on the weekly scan" (owner, Jan 2 2027).
// Shown once for each find, wherever he opens the app. He can wave it off.
const TOLD='jeremiah.extract.told';
const told=()=>{try{return localStorage.getItem(TOLD)||'';}catch{return '';}};
export default function NewSermons(){
 const [fresh,setFresh]=useState(null);
 useEffect(()=>{
  if(!ownerHere())return undefined;let on=true;
  checkFollows().then(l=>{const f=l.filter(x=>x.fresh.length),mark=f.map(x=>x.id+x.checkedAt).sort().join();if(on&&f.length&&mark!==told())setFresh({many:f.reduce((t,x)=>t+x.fresh.length,0),from:f.map(x=>x.title),mark});}).catch(()=>{});
  return()=>{on=false;};
 },[]);
 if(!fresh)return null;
 const done=()=>{try{localStorage.setItem(TOLD,fresh.mark);}catch{/* it may show again */}setFresh(null);};
 return <div className="ns-alert" role="status"><a href="#extract" onClick={done}><strong>{fresh.many===1?'1 new sermon or episode':`${fresh.many} new sermons or episodes`}</strong><span>{fresh.from.slice(0,2).join(', ')}{fresh.from.length>2?` and ${fresh.from.length-2} more`:''}</span></a><button type="button" aria-label="Dismiss" onClick={done}>×</button></div>;
}
