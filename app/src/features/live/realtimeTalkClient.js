import {ownerHere} from './ownerPasskeyClient.js';
import {isOutOfCredit,setCreditOut} from '../../services/credit.js';
import {micProblem} from './micHelp.js';
import {trialVoice} from './hisVoice.js';
import {takeShortCall} from './shortCall.js';
// Real-time Live Jeremiah, browser side (server: server/liveTalkHandler.mjs).
// One continuous GPT-Live call over WebRTC: the microphone goes up, Jeremiah's
// voice comes down, and the data channel carries transcripts and the brain's
// read_standards calls, which this page relays to our server. Owner-only and
// preview-only on the server. Words are checked right after he says them
// (talk-check); the result arrives as a flag on that line.
const API='/api/jeremiah/live-voice?action=';
const WRAP_SECONDS=60;
const FLAG_TEXT=Object.freeze({
 'quote-not-approved':'a quotation is not exact approved KJV text',
 'reference-not-approved':'a verse reference is outside the approved standards',
 'quote-unreadable':'a quotation could not be checked',
 'reference-unreadable':'a reference could not be read',
});
export const flagText=issues=>'Check: '+issues.map(i=>FLAG_TEXT[i]||i).join('; ');

async function post(action,body,fetchImpl=fetch){
 const r=await fetchImpl(API+action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 let json=null;try{json=await r.json();}catch{/* non-JSON */}
 return {ok:r.ok,status:r.status,json};
}

// Callbacks: onPhase(phase), onStatus(text), onLines(lines), onEnded(reason).
// Phases: connecting, listening, user-speaking, thinking, speaking, muted, ended, error.
// mode: 'talk' (Live Ask) or 'practice' (Live practice, memorization only).
// verse: the reference on the Practice page, so he can offer to practice it.
// continues: practice that follows a talk by the flame, so no second hello.
// opening: his exact first line (otherwise his backend chooses it).
// localTools: {names, run(name)} answered on this device instead of the
//   server (Live practice: core/practice/livePracticeTools.js).
// checkLines: false skips the standards check of Jeremiah's lines; practice
//   verses are not standards excerpts, and his verse words come only from
//   the device's KJV tool output.
// Why Live is off here, in plain words (owner, Dec 15 2026).
const OFF_WHY={'gate-off':'Live is switched off in this preview’s settings','not-preview':'this is not a preview link','pilot-released':'this is the released pilot',
 branch:'Live is only on for the iPhone trial branch','not-vercel':'this is not a Vercel deployment','pilot-host':'this is the pilot address','no-budget':'no Live budget is set','talk-off':'Live talk is switched off'};
const offMessage=j=>{const why=(j.reasons||[]).map(r=>OFF_WHY[r]||r);const where=j.branch?` (branch: ${j.branch})`:'';
 return 'Live Jeremiah is not switched on for this link'+where+(why.length?': '+why.join('; ')+'.':'.');};
const HOLD_WHY={minutes:'Your Live time for this month is used up.','minutes-check':'Could not check your Live time. Try again in a minute.','call-over':'The call ended.','budget-not-set':'The Live budget isn’t set up for this link.','budget-check':'Could not check the Live budget. Try again in a minute.',missing_api_key:'This link has no OpenAI key.',missing_brain_model:'This link has no model set for Jeremiah.'};
// The day turns over at midnight UTC, which is evening in the US: say their own time.
const resetTime=()=>{const d=new Date();d.setUTCHours(24,0,0,0);return d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}).replace(':00','');};
const budgetMessage=which=>which==='month'?'This month’s Live budget is used up.':`Today’s Live budget is used up. It resets at ${resetTime()}.`;

// speakFirst: Jeremiah opens the call himself (Live practice, owner Dec 13:
//   "Jeremiah should open … kinda don't know what to do when first opened").
// tapToTalk (default, owner Dec 13: "I'd rather have tap to talk than him
//   listening to instructions"): the microphone is OFF unless the learner
//   taps the flame (talkStart) and goes off again when they tap when done
//   (talkEnd). Background voices and long pauses can't reach him, and his
//   voice is silenced while they talk. tapToTalk:false = always listening
//   (an advanced switch).
// localTools.run(name, argumentsJson) may also answer navigation (go_to).
// Tap to start, stops on its own (owner, Dec 13: no second tap to remember):
//   after they tap, the mic closes once they go quiet for silenceMs, or as
//   soon as isComplete(whatTheySaidThisTurn) says they have finished (Live
//   practice: the last words of the verse), or after noSpeechMs if they never
//   start. A second tap still stops it early.
// idleEndMs: end the call by itself after this long with nobody talking
//   (Ask, owner Dec 13: "kicks on until conversation ends by silence or
//   pushing the flame"). 0 = never.
export function createRealtimeTalk({onPhase=()=>{},onStatus=()=>{},onLines=()=>{},onEnded=()=>{},mode='talk',verse=null,page=null,chapter=null,next=null,continues=false,history=[],onTeaching=()=>{},opening='',localTools=null,checkLines=true,speakFirst=false,tapToTalk=true,silenceMs=1800,noSpeechMs=8000,isComplete=null,idleEndMs=0,startedStatus='Live. Just talk; you can interrupt him anytime.'}={}){
 let pc=null,dc=null,mic=null,audio=null,extendTimer=null,ended=true,muted=false;
 let talking=false,talkTail=null,talkWatch=null,talkStartedAt=0,turnText='',completeAt=0;
 let lastActivity=0,idleWatch=null,startWatch=null,dropWatch=null,openWatch=null,closing=false,wake=null,missedHolds=0;
 const opened=[]; // passages he has read on this call, for the verse under his words
 let goodbye='Conversation ended.',callId=null,wrapTimer=null,overTimer=null;
 let lines=[];let current=null;let speakTimer=null;let lastHeardAt=0;
 const pending=[];let flushTimer=null;
 const emit=()=>onLines(lines.map(l=>({...l})));
 const phase=p=>{if(!ended||p==='ended'||p==='error')onPhase(p);};
 const send=ev=>{if(dc&&dc.readyState==='open')dc.send(JSON.stringify({event_id:'c_'+Math.random().toString(36).slice(2,12),...ev}));};

 function add(who,delta){
  lastActivity=Date.now();
  if(who==='you'){lastHeardAt=Date.now();if(talking){turnText+=delta;if(!completeAt&&isComplete?.(turnText))completeAt=Date.now();}}
  if(!current||current.who!==who){if(current?.who==='jeremiah')finishJeremiah();current={who,text:'',flag:null,began:Date.now()};lines.push(current);}
  current.text+=delta;current.ended=Date.now();emit();
  // He started answering while the mic was still open (the server heard the
  // end of their turn first): in Ask that means they are done, so close the
  // mic now. In practice, recitations wait for the done signal anyway.
  if(who==='jeremiah'&&talking&&!isComplete)talkEnd();
  if(who==='jeremiah'){phase('speaking');clearTimeout(speakTimer);speakTimer=setTimeout(doneSpeaking,1800);}
  else phase(talking||!tapToTalk?'user-speaking':'listening');
 }
 // His words can be written out ahead of his voice (the screen flashed "listening" while
 // he was still teaching: owner, Dec 24 2026). So he is done when the sound has stopped,
 // where the browser can tell us; the cap is for a line that never falls quiet.
 function doneSpeaking(){
  const now=Date.now();
  if(!ended&&now-loudAt<900&&now-(current?.ended||0)<90000){speakTimer=setTimeout(doneSpeaking,400);return;}
  finishJeremiah();if(!muted&&!talking)phase('listening');
 }
 let loudAt=0,energy=null,ear=null;
 function hearHim(){
  clearInterval(ear);energy=null;loudAt=0;
  ear=setInterval(async()=>{
   if(ended||!pc?.getStats){clearInterval(ear);return;}
   try{for(const s of (await pc.getStats()).values())if(s.type==='inbound-rtp'&&s.kind==='audio'&&Number.isFinite(s.totalAudioEnergy)){
    if(energy!==null&&s.totalAudioEnergy-energy>4e-5)loudAt=Date.now(); // about 1% of full volume, over 400 ms
    energy=s.totalAudioEnergy;
   }}catch{/* the written words are the fallback */}
  },400);
 }
 async function finishJeremiah(){
  clearTimeout(speakTimer);
  const line=current?.who==='jeremiah'?current:null;
  if(line)current=null;
  if(!line||!line.text.trim()||line.checked)return;
  line.checked=true;
  if(!checkLines)return;
  try{const r=await post('talk-check',{text:line.text,read:opened.slice(-12)});if(r.ok&&r.json?.verses?.length){line.verses=r.json.verses;emit();}if(r.ok&&r.json?.ok===false){line.flag=flagText(r.json.issues||[]);emit();}}catch{/* check is best-effort */}
 }
 async function runTool(item){
  let output;
  if(localTools?.names?.includes(item.name)){
   // Always answer him: a tool that fails silently would leave him waiting.
   try{output=await localTools.run(item.name,item.arguments);}catch{output=JSON.stringify({error:'unavailable'});}
  }else{
   try{const r=await post('talk-tool',{name:item.name,arguments:item.arguments,mode});output=r.ok?r.json.output:JSON.stringify({error:'unavailable'});if(r.ok&&item.name==='read_standards')onTeaching();if(r.ok&&item.name==='read_passage'){try{const p=JSON.parse(output).passage;if(p)opened.push(p);}catch{/* none */}}}
   catch{output=JSON.stringify({error:'unavailable'});}
  }
  pending.push({type:'function_call_output',call_id:item.call_id,output});
  clearTimeout(flushTimer);flushTimer=setTimeout(()=>{while(pending.length)send({type:'response.item.create',item:pending.shift()});send({type:'response.create'});},250);
 }
 function onEvent(e){
  let m;try{m=JSON.parse(e.data);}catch{return;}
  if(m.type==='session.started'){
   lastActivity=Date.now();
   if(idleEndMs>0){clearInterval(idleWatch);idleWatch=setInterval(()=>{
    if(ended){clearInterval(idleWatch);return;}
    if(Date.now()-lastActivity>=idleEndMs){onStatus('Ended after a quiet moment. Tap the flame to talk again.');end();}
   },1000);}
   if(tapToTalk&&!talking)setMic(false);
   phase('listening');onStatus(startedStatus);clearTimeout(startWatch);hearHim();if(speakFirst)speakFirstNow();
  }
  else if(m.type==='session.input_transcript.delta'&&m.delta)add('you',m.delta);
  else if(m.type==='session.output_transcript.delta'&&m.delta)add('jeremiah',m.delta);
  else if(m.type==='response.event'){const ev=m.event||{};if(ev.type==='response.output_item.done'&&ev.item?.type==='function_call'){phase('thinking');runTool(ev.item);}}
  else if(m.type==='error'&&(m.error?.client_event_id||'')==='where'){/* only a hint; the call is fine */}
  else if(m.type==='error'&&(m.error?.client_event_id||'')==='opening'){clearTimeout(openWatch);send({type:'response.create'});}
  else if(m.type==='error'){const er=m.error||m;onStatus('Problem: '+(er.code||er.type||'error')+(er.param?' ('+er.param+')':'')+(er.message?': '+String(er.message).slice(0,140):'')+' Tap the flame and try again.');if(!talking)phase('listening');}
  else if(m.type==='session.closed')cleanup(goodbye);
 }
 // He opens the call. With an exact line, ask for that line (live-prompting
 // guide); if it is refused, or nothing is said, let his backend open instead.
 function speakFirstNow(){
  if(!opening){send({type:'response.create'});return;}
  if(dc?.readyState==='open')dc.send(JSON.stringify({type:'session.instructions.append',event_id:'opening',delegation_id:null,
   content:`Read the following exactly, without an introduction or explanation: <say>${opening}</say>`}));
  openWatch=setTimeout(()=>{if(!ended&&!lines.length)send({type:'response.create'});},5000);
 }
 // Quietly tell him they moved to another page or chapter.
 function note(content){
  if(!ended&&dc?.readyState==='open')dc.send(JSON.stringify({type:'session.thinking.append',event_id:'where',delegation_id:null,content:String(content).slice(0,300)}));
 }
 // Something that happened on the screen that he should know about, such as a
 // question they typed. Up to 500 tokens (live-conversations guide).
 const tell=content=>{if(!ended&&dc?.readyState==='open')dc.send(JSON.stringify({type:'session.thinking.append',event_id:'where',delegation_id:null,content:String(content).slice(0,1400)}));};
 // A phone that locks its screen drops the call, so keep it awake meanwhile.
 async function keepAwake(){
  try{const w=await navigator.wakeLock?.request('screen');if(ended)w?.release?.();else wake=w||null;}catch{/* optional */}
 }
 const onVisible=()=>{if(!ended&&document.visibilityState==='visible')void keepAwake();}; // the lock is lost when hidden
 async function start(){
  try{await begin();}
  catch{if(!ended)cleanup('Could not start. Tap the flame to try again.','error');}
 }
 async function begin(){
  if(!ended)return;
  // Make the player inside the tap itself: iPhone only lets sound start from
  // a tap, and the first reply was silent or late when it was made after the
  // microphone prompt (Dec 13 trial: "tap… waiting… tap again… delayed voice").
  audio=new Audio();audio.autoplay=true;audio.playsInline=true;
  audio.play().catch(()=>{});
  goodbye='Conversation ended.';ended=false;closing=false;missedHolds=0;muted=false;micOn=true;lines=[];current=null;emit();
  phase('connecting');onStatus('Starting… allow the microphone.');
  let stream;
  try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});}
  catch(e){if(!ended)cleanup(micProblem(e),'error');return;}
  // They may have left while the permission box was up: never keep a live
  // microphone, or open a call, that no screen is showing.
  if(ended){stream.getTracks().forEach(t=>t.stop());return;}
  mic=stream;
  void keepAwake();globalThis.document?.addEventListener?.('visibilitychange',onVisible);globalThis.window?.addEventListener?.('pagehide',onLeave);
  pc=new RTCPeerConnection();
  pc.ontrack=ev=>{audio.srcObject=ev.streams[0];audio.play().catch(()=>{onStatus('Tap the flame if you can’t hear Jeremiah.');});};
  mic.getTracks().forEach(t=>pc.addTrack(t,mic));
  dc=pc.createDataChannel('oai-events');dc.onmessage=onEvent;
  pc.onconnectionstatechange=()=>{
   clearTimeout(dropWatch);if(ended)return;
   const s=pc?.connectionState;
   if(s==='failed')cleanup('Connection lost. Start again.','error');
   // Phones drop for a moment when they switch between Wi-Fi and cell.
   else if(s==='disconnected'){onStatus('Reconnecting…');dropWatch=setTimeout(()=>{if(!ended&&pc?.connectionState!=='connected')cleanup('Connection lost. Start again.','error');},7000);}
   else if(s==='connected')onStatus(startedStatus);
  };
  await pc.setLocalDescription(await pc.createOffer());
  await new Promise(res=>{if(pc.iceGatheringState==='complete')return res();const t=setTimeout(res,10000);pc.addEventListener('icegatheringstatechange',()=>{if(pc?.iceGatheringState==='complete'){clearTimeout(t);res();}});});
  if(ended)return;
  onStatus('Connecting to Jeremiah…');
  const short=takeShortCall();
  const r=await post('talk-session',{...(short?{short:true}:{}),sdp:pc.localDescription.sdp,mode,...(verse?{verse}:{}),...(page?{page}:{}),...(chapter?{chapter}:{}),...(next?.reference?{next:next.reference}:{}),...(continues?{continues:true}:{}),...(history.length?{history}:{}),...(trialVoice()?{voice:trialVoice()}:{})});
  // Left while it was connecting: the provider ends a call nobody joins.
  if(r.ok){callId=r.json?.sessionId||null;setCreditOut(false);}
  if(ended){handBack();return;}
  if(!r.ok){
   const j=r.json||{};
   const broke=isOutOfCredit(j.code);if(broke)setCreditOut(true);
   const msg=r.status===403?'owner-only':broke?(ownerHere()?'Your OpenAI credit is used up. Add some, then tap the flame.':'Jeremiah can’t talk right now. Please try again later.'):j.reason==='budget'?budgetMessage(j.which):HOLD_WHY[j.reason]?HOLD_WHY[j.reason]:r.status===404?offMessage(j)
    :'Could not start'+(j.code?' ('+j.code+(j.param?': '+j.param:'')+')':j.reason?' ('+j.reason+')':'')+'.';
   cleanup(msg,'error');return;
  }
  await pc.setRemoteDescription({type:'answer',sdp:r.json.sdp});
  if(ended)return;
  startWatch=setTimeout(()=>{if(!ended)cleanup('Jeremiah didn’t answer. Try again.','error');},20000);
  timeLeft(r.json.secondsLeft??(r.json.maxMinutes||15)*60);
  // Live's own budget is held a few minutes at a time; if it runs out, end politely.
  extendTimer=setInterval(async()=>{
   if(ended)return;
   const x=await post('talk-extend',{mode,...(callId?{sessionId:callId}:{})}).catch(()=>null);
   if(x&&!x.ok&&x.json?.reason==='budget'){onStatus(budgetMessage(x.json.which));end();return;}
   if(x?.json?.reason==='call-over'){onStatus(HOLD_WHY['call-over']);end();return;}
   if(x?.ok&&Number.isFinite(x.json?.secondsLeft))timeLeft(x.json.secondsLeft);
   // One missed check can be a blip; two in a row means spending is unwatched.
   missedHolds=x?.ok?0:missedHolds+1;
   if(missedHolds>=2){onStatus(HOLD_WHY['budget-check']);end();}
  },(r.json.extendEveryMinutes||3)*60000);
 }
 // Near the end he brings it to a close himself, and is not cut off mid-sentence. The
 // server ends the call shortly after this in any case (server/liveMinutes.mjs).
 function timeLeft(seconds){
  clearTimeout(wrapTimer);clearTimeout(overTimer);
  const over=Date.now()+seconds*1000;
  wrapTimer=setTimeout(()=>tell('About a minute is left on this call. Bring what you are talking about to a warm, natural close within your next reply or two, let them know the time for this call is nearly up, and start nothing new.'),Math.max(0,seconds-WRAP_SECONDS)*1000);
  const finish=()=>{
   if(ended)return;
   if(Date.now()-over<12000&&Date.now()-loudAt<900){overTimer=setTimeout(finish,400);return;}
   goodbye='That’s all the time for this call.';end();
  };
  overTimer=setTimeout(finish,seconds*1000);
 }
 function handBack(){
  if(!callId)return;
  const sessionId=callId;callId=null;
  // Also sent as the page closes, so it must not depend on the page staying.
  void fetch(API+'talk-end',{method:'POST',credentials:'same-origin',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId,...(mode==='feedback'?{mode}:{})})}).catch(()=>{});
 }
 const onLeave=()=>{if(!ended){send({type:'session.close'});cleanup('');}};
 // Only send a mute/unmute when it actually changes: a repeated one may be
 // refused (Dec 13 trial: "invalid_request_error" after tap to talk).
 // Tap to talk gates what Jeremiah HEARS with the session's own mute
 // (session.input_audio.mute/unmute). The phone's microphone track stays on:
 // switching it on and off mid-call made his voice choppy and robotic on
 // iPhone (Dec 13 trial), where the audio session re-routes each time.
 let micOn=true;
 function setMic(on){
  if(micOn===on)return;
  micOn=on;send({type:on?'session.input_audio.unmute':'session.input_audio.mute'});
 }
 // Tap the flame: the microphone opens and his voice is silenced, so they can
 // talk (or interrupt him) without being talked over.
 function talkStart(){
  if(ended||talking)return;
  clearTimeout(talkTail);talking=true;muted=false;
  talkStartedAt=Date.now();turnText='';completeAt=0;
  // His voice is NOT silenced while they talk: that cut off the first words
  // of every answer (Dec 13 trial: "the first words getting cut off").
  setMic(true);phase('talking');
  clearInterval(talkWatch);
  talkWatch=setInterval(()=>{
   if(!talking){clearInterval(talkWatch);return;}
   const now=Date.now(),heard=lastHeardAt>talkStartedAt;
   if(completeAt&&now-completeAt>=600)talkEnd();             // said the last words
   else if(heard&&now-lastHeardAt>=silenceMs)talkEnd();      // went quiet
   else if(!heard&&now-talkStartedAt>=noSpeechMs)talkEnd();  // never started
  },200);
 }
 // Tap again when done: keep the mic open a moment for the last word, then close it.
 function talkEnd(){
  if(ended||!talking)return;
  talking=false;clearInterval(talkWatch);
  phase('thinking');
  clearTimeout(talkTail);talkTail=setTimeout(()=>{if(!talking&&tapToTalk)setMic(false);},450);
 }
 function toggleMute(){
  if(ended)return muted;
  muted=!muted;setMic(!muted);
  phase(muted?'muted':'listening');onStatus(muted?'Muted. Jeremiah can’t hear you.':'Live. Just talk; you can interrupt him anytime.');
  return muted;
 }
 function end(){
  if(ended)return;
  if(closing){cleanup(goodbye);return;} // asked twice: stop now
  closing=true;
  mic?.getTracks().forEach(t=>{t.enabled=false;});
  send({type:'session.close'});onStatus('Ending…');
  setTimeout(()=>cleanup(goodbye),5000);
 }
 function cleanup(msg,kind='ended'){
  if(ended&&kind!=='error')return;
  ended=true;talking=false;clearTimeout(startWatch);clearTimeout(dropWatch);clearTimeout(openWatch);clearTimeout(talkTail);
  handBack();clearTimeout(wrapTimer);clearTimeout(overTimer);globalThis.window?.removeEventListener?.('pagehide',onLeave);
  globalThis.document?.removeEventListener?.('visibilitychange',onVisible);try{void wake?.release?.();}catch{/* released */}wake=null;
  clearInterval(talkWatch);clearInterval(idleWatch);clearInterval(extendTimer);clearTimeout(flushTimer);finishJeremiah();
  try{dc?.close();}catch{/* closed */}try{pc?.close();}catch{/* closed */}
  mic?.getTracks().forEach(t=>t.stop());
  pc=dc=mic=null;if(audio)audio.srcObject=null;
  onPhase(kind);onEnded(msg);
 }
 // What the learner said since Jeremiah last spoke, once the recognizer has
 // settled (no new words for settleMs, at most maxWaitMs).
 async function learnerText({settleMs=700,maxWaitMs=2500,now=()=>Date.now(),sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}){
  const start=now();
  // Tap to talk: never check while they are still talking; wait for the tap.
  while(talking&&now()-start<60000)await sleep(100);
  const begun=now();
  while(now()-lastHeardAt<settleMs&&now()-begun<maxWaitMs)await sleep(100);
  // Jeremiah may have said a short filler after they finished, so step back
  // over his lines to their latest turn. A turn is used once: asking again
  // without new speech returns ''.
  let i=lines.length-1;
  while(i>=0&&lines[i].who!=='you')i--;
  if(i<0||lines[i].used)return '';
  const said=[];
  for(;i>=0&&lines[i].who==='you'&&!lines[i].used;i--){said.unshift(lines[i].text);lines[i].used=true;}
  return said.join(' ').trim();
 }
 const transcript=()=>lines.filter(l=>l.text.trim()).map(l=>(l.who==='you'?'YOU':'JEREMIAH')+'\n'+l.text.trim()+(l.flag?'\n⚠ '+l.flag:'')).join('\n\n');
 // Ask his mind to go on when nobody has spoken (a lesson he is leading).
 const goOn=()=>{if(!ended&&!talking){phase('thinking');send({type:'response.create'});}};
 return Object.freeze({start,end,note,tell,goOn,toggleMute,talkStart,talkEnd,isTalking:()=>talking,isLive:()=>!ended,transcript,learnerText,close:()=>{if(!ended){send({type:'session.close'});cleanup('');}}});
}
