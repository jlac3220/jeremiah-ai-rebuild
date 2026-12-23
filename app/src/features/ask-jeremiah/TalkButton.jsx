const clock=s=>`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
export default function TalkButton({talk,disabled}){
 const on=talk.state==='listening',wait=talk.state==='starting'||talk.state==='writing';
 return <button type="button" className={'aj-coach-talk'+(on?' is-on':'')} onClick={on?talk.stop:talk.start} disabled={disabled||wait}>
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">{on?<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>
   :<g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></g>}</svg>
  {on?<>Tap when you’re done <span aria-hidden="true">{clock(talk.seconds)}</span></>:talk.state==='starting'?'Opening the microphone…':talk.state==='writing'?'Writing down what you said…':'Talk'}
 </button>;
}
