import {useState} from 'react';
import {setShortCall,shortCallSet} from './shortCall.js';

export default function ShortCall(){
 const [on,setOn]=useState(shortCallSet);const flip=v=>{setShortCall(v);setOn(v);};
 return <section className="ac-taught" aria-labelledby="ac-short">
  <h2 id="ac-short">When time runs out</h2>
  <p>{on?'Your next call will be two minutes long. Talk to him the way you normally would and see how he closes.':'Hear how he wraps up when someone’s Live time is nearly gone. This makes only your next call two minutes long.'}</p>
  <button type="button" className="ac-copy" onClick={()=>flip(!on)}>{on?'Keep it full length':'Make my next call short'}</button>
 </section>;
}
