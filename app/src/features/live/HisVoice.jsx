import {useState,useSyncExternalStore} from 'react';
import {VOICES,setTrialVoice,trialVoice} from './hisVoice.js';
import {getVoice,subscribeVoice,tapVoice} from './liveVoiceStore.js';

export default function HisVoice(){
 const [picked,setPicked]=useState(()=>trialVoice()||'ash');const voice=useSyncExternalStore(subscribeVoice,getVoice,getVoice);
 const name=VOICES.find(v=>v.id===picked)?.name;
 return <section className="ac-taught" aria-labelledby="ac-voice">
  <h2 id="ac-voice">His voice</h2>
  <p>Pick one, then call him to hear it. Your pick is only for this device while you decide.</p>
  <div className="ac-voices" role="radiogroup" aria-label="His voice">{VOICES.map(v=><label key={v.id}>
   <input type="radio" name="his-voice" value={v.id} checked={picked===v.id} disabled={voice.live} onChange={()=>{setTrialVoice(v.id);setPicked(v.id);}}/>
   <span><b>{v.name}</b> {v.about}</span></label>)}</div>
  {voice.ready&&<button type="button" className="ac-copy" onClick={tapVoice}>{voice.live?'End the call':`Call him as ${name}`}</button>}
 </section>;
}
