// Jeremiah Live: deterministic MOCK transport (issue #91, assignment #81 7381987874).
// No microphone, no WebRTC, no network, no audio. It emits the same UI events
// a real transport adapter will, on an injected scheduler, so the screen's
// states (connecting, speech, interruption, delegation, standby, mute, error,
// cancellation) can be shown and tested without pretending a voice is
// connected. Every line it "speaks" is fixed mock text, labelled as such.

export const MOCK_LINES=Object.freeze({
 greeting:'Shalom. This is a practice run of a live conversation about the Shema. Ask me about it, or interrupt me whenever you like.',
 interruptedQuestion:'Wait. What does “one LORD” mean?',
 interruptedAnswer:'Good question. When Moses said the LORD is one, he meant one God, not several. Shall we read the verse together?',
 question:'What does the Shema say?',
 // KJV, exact wording (Deuteronomy 6:4).
 answer:'Deuteronomy 6:4 says, “Hear, O Israel: The LORD our God is one LORD.” There is one God, and the Shema says so plainly.',
 answerSource:'Deuteronomy 6:4 (KJV)',
});
const CHUNK_MS=170,CONNECT_MS=1100,YIELD_MS=350,THINK_MS=900;

export function createMockLiveTransport({emit,setTimer=(fn,ms)=>setTimeout(fn,ms),clearTimer=id=>clearTimeout(id),now=()=>Date.now()}={}){
 if(typeof emit!=='function')throw new Error('emit required');
 let pending=new Set(),phase='idle',muted=false,closed=false;
 const later=(ms,fn)=>{const id=setTimer(()=>{pending.delete(id);if(!closed)fn();},ms);pending.add(id);return id;};
 const cancelAll=()=>{for(const id of pending)clearTimer(id);pending=new Set();};
 const send=event=>{if(closed)return;if(event.type==='connected'||event.type==='jeremiah-speech-end'||event.type==='resume')phase='listening';
  if(event.type==='jeremiah-speech-start')phase='speaking';if(event.type==='user-speech-start')phase='user';if(event.type==='user-speech-end')phase='thinking';if(event.type==='standby')phase='standby';emit(event);};
 function speak(text,{source=null,delay=0}={}){
  const words=text.split(' '),chunks=[];
  for(let i=0;i<words.length;i+=3)chunks.push((i?' ':'')+words.slice(i,i+3).join(' '));
  later(delay,()=>{send({type:'jeremiah-speech-start',source});
   chunks.forEach((c,i)=>later(CHUNK_MS*(i+1),()=>send({type:'jeremiah-speech-delta',text:c})));
   later(CHUNK_MS*(chunks.length+1),()=>send({type:'jeremiah-speech-end'}));});
 }
 function userTurn(text,answer,source){
  if(muted||phase==='connecting'||phase==='idle')return false;
  if(phase==='standby')send({type:'resume'});
  const overlapping=phase==='speaking';
  // Interruption: Jeremiah's remaining speech is cancelled immediately.
  if(overlapping)cancelAll();
  send({type:'user-speech-start'});
  if(overlapping)later(YIELD_MS,()=>send({type:'yielded'}));
  later(YIELD_MS+900,()=>{send({type:'user-speech-end',text});speak(answer,{source,delay:THINK_MS});});
  return true;
 }
 return Object.freeze({
  mock:true,
  connect(){if(phase!=='idle'||closed)return;phase='connecting';later(CONNECT_MS,()=>{send({type:'connected',at:now()});speak(MOCK_LINES.greeting,{delay:300});});},
  speakOver(){return userTurn(MOCK_LINES.interruptedQuestion,MOCK_LINES.interruptedAnswer,null);},
  askQuestion(){return userTurn(MOCK_LINES.question,MOCK_LINES.answer,MOCK_LINES.answerSource);},
  goQuiet(){if(phase==='listening')send({type:'standby'});},
  mute(){if(closed)return;muted=true;send({type:'mute'});},
  unmute(){if(closed)return;muted=false;send({type:'unmute'});},
  dropConnection(){if(closed||phase==='idle')return;cancelAll();send({type:'error',reason:'connection-lost'});closed=true;emit({type:'ended',reason:'connection-lost',at:now()});},
  end(){if(closed)return;const before=phase==='connecting';cancelAll();closed=true;emit({type:'ended',reason:before?'cancelled-before-connect':'user-ended',at:now()});},
  pendingCount:()=>pending.size,
 });
}
