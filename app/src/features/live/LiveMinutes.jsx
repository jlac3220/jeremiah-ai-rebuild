import {useEffect,useState} from 'react';
import {minutesLine} from './minutesLine.js';

// This month's Live minutes, as the server counted them. Nothing shows until it answers.
export default function LiveMinutes({live=false}){
 const [used,setUsed]=useState(null);
 useEffect(()=>{
  if(live)return undefined;
  let on=true;
  // A moment after a call ends, so its unused minutes are back first.
  const t=setTimeout(()=>fetch('/api/jeremiah/live-voice?action=talk-minutes',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}'})
   .then(r=>r.ok?r.json():null).then(j=>{if(on&&j?.ok)setUsed(j);}).catch(()=>{}),1200);
  return ()=>{on=false;clearTimeout(t);};
 },[live]);
 return used&&<p><strong>{minutesLine(used)}</strong></p>;
}
