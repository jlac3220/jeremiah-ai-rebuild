// Jeremiah Live voice preview: browser controller (assignment #81 7383683310).
// Talks only to /api/jeremiah/live-voice on this site. Plays only audio the
// server returned for the CURRENT turn; captions are exactly the approved
// text that came with it. Holds no key, stores nothing (memory only; the
// session token is dropped when the page closes).
//
// Turn ordering across stateless requests: turns are sent one at a time, each
// with the newest server-signed token, so safety mode is never lost to a
// race. Pressing Talk while Jeremiah speaks (barge-in) stops playback at
// once; an answer that arrives for a turn the learner has already talked
// over is discarded, never played.
//
// Streaming (assignment #81 7384207221): when the player can stream
// (player.stream), requests ask for NDJSON. The server sends the approved
// captions ('meta') only after the authorization was redeemed, then the TTS
// audio of exactly that text as it arrives, then 'done' with the new token.
// The stream is always read to the end (even after barge-in) so the newest
// token, and with it safety mode, is never lost; only PLAYBACK is dropped.
//
// Timing (browser monotonic clock, performance.now): speechEnd is when the
// learner releases Talk; audioOnset is the audio element's first 'playing'
// event. endToEndMs = audioOnset - speechEnd, the number the owner asked for.
const ENDPOINT='/api/jeremiah/live-voice';
export function base64ToBytes(b64){const bin=atob(b64);const out=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i);return out;}

export function createVoicePreviewClient({fetchImpl=(...a)=>fetch(...a),now=()=>performance.now(),player,emit=()=>{}}={}){
 if(!player||typeof player.play!=='function'||typeof player.stop!=='function')throw new Error('player required');
 let token=null,turn=0,latest=0,chain=Promise.resolve(),closed=false,generation=0;const interruptions=[];
 const results=[];
 const canStream=typeof player.stream==='function';
 async function post(action,{headers={},body}={},ctx=null){
  const r=await fetchImpl(ENDPOINT+'?action='+action,{method:'POST',credentials:'same-origin',headers:canStream?{...headers,Accept:'application/x-ndjson, application/json'}:headers,body});
  const type=String(r.headers?.get?.('content-type')||'');
  if(ctx&&/application\/x-ndjson/.test(type)&&r.body?.getReader)return readStream(r,ctx);
  let json=null;try{json=await r.json();}catch{/* non-JSON body */}
  return {status:r.status,json:json||{}};
 }
 // NDJSON: meta -> audio* -> done | error.
 async function readStream(r,{turnId,speechEnd,mode='voice',session}){
  const reader=r.body.getReader();const dec=new TextDecoder();let buf='',entry=null,sink=null,done=null;
  const live=()=>session===generation&&turnId===latest&&!closed;
  const handle=msg=>{
   if(session!==generation||closed)return;
   if(msg.type==='meta'){
    entry={turnId,mode,decision:msg.decision,captions:msg.captions,heard:msg.heard,verseReferences:msg.verseReferences||[],sources:[],server:null,speechEnd,audioOnset:null,endToEndMs:null,played:false,streamed:true};
    results.push(entry);
    if(!live()){entry.discarded=true;emit({type:'discarded',entry});return;}
    emit({type:'answer',entry});
    sink=player.stream({onPlaying:()=>{if(!live())return;entry.audioOnset=now();entry.played=true;if(speechEnd!=null)entry.endToEndMs=Math.round(entry.audioOnset-speechEnd);emit({type:'onset',entry});}});
   }else if(msg.type==='audio'){
    if(sink&&live())sink.push(base64ToBytes(msg.b64));
    else if(sink&&entry&&!entry.discarded){entry.discarded=true;sink=null;emit({type:'discarded',entry});}
   }else if(msg.type==='done'){done=msg;if(entry){entry.sources=msg.sources||[];entry.server=msg.timing||null;}}
   else if(msg.type==='error'){done={ok:false,reason:msg.reason||'failed'};}
  };
  for(;;){
   const {done:end,value}=await reader.read();
   if(value)buf+=dec.decode(value,{stream:true});
   let i;while((i=buf.indexOf('\n'))>=0){const line=buf.slice(0,i);buf=buf.slice(i+1);if(line.trim()){let m=null;try{m=JSON.parse(line);}catch{/* skip */}if(m)handle(m);}}
   if(end)break;
  }
  if(live())sink?.end();
  if(done?.ok===false)return {status:503,json:done,entry};
  return {status:200,json:done||{},entry,streamed:true};
 }
 async function speak(r,{turnId,speechEnd,mode='voice',session}){
  if(r.streamed)return r.entry||{turnId,decision:r.json.decision,captions:null,played:false};
  const entry={turnId,mode,decision:r.json.decision,captions:r.json.captions,heard:r.json.heard,verseReferences:r.json.verseReferences||[],sources:r.json.sources||[],server:r.json.timing||null,speechEnd,audioOnset:null,endToEndMs:null,played:false};
  results.push(entry);
  if(turnId!==latest||closed){entry.discarded=true;emit({type:'discarded',entry});return entry;}
  if(!r.json.audio){emit({type:'answer',entry});return entry;}
  emit({type:'answer',entry});
  await player.play(base64ToBytes(r.json.audio.base64),{onPlaying:()=>{
   if(session!==generation||turnId!==latest||closed)return;
   entry.audioOnset=now();entry.played=true;
   if(speechEnd!=null)entry.endToEndMs=Math.round(entry.audioOnset-speechEnd);
   emit({type:'onset',entry});
  }});
  return entry;
 }
 return Object.freeze({
  async status(){const r=await fetchImpl(ENDPOINT+'?action=status',{method:'GET',credentials:'same-origin'});let j={};try{j=await r.json();}catch{/* non-JSON body */}return {status:r.status,...j};},
  // `surface` (#81 7412625248): {kind:'ask'} | {kind:'lesson',lessonId,step}
  // | {kind:'practice',passage,mode}. The server validates it and seals it
  // into the session; it can only narrow what Jeremiah may say.
  open(surface,{textOnly=false}={}){
   if(generation>0&&!closed)player.stop();
   const session=++generation;
   closed=false;
   token=null;
   turn=0;
   latest=0;
   results.length=0;
   interruptions.length=0;
   const opening={turnId:0,speechEnd:null,mode:'open',session};
   const run=async()=>{
    const r=await post('open',{headers:{'Content-Type':'application/json'},body:JSON.stringify({...surface&&{surface},...textOnly&&{textOnly:true}})},opening);
    if(session!==generation||closed)return null;
    if(r.status!==200){emit({type:'error',status:r.status,reason:r.json.reason||'failed',blockers:r.json.blockers});return null;}
    token=r.json.sessionToken;
    return speak(r,opening);
   };
   const p=run();
   chain=p.catch(()=>{});
   return p;
  },
  // Typed turn (optional typing) in the SAME gated session: same token chain,
  // ordering and barge-in rules as a spoken turn; the server skips only the
  // transcription step.
  submitText(text){
   const t=String(text||'').trim();if(!t)return Promise.resolve(null);
   player.stop();
   const session=generation;
   const turnId=++turn;latest=turnId;const speechEnd=now();
   const run=async()=>{
    if(session!==generation||closed)return null;
    emit({type:'thinking',turnId});
    const r=await post('turn',{headers:{'Content-Type':'text/plain; charset=utf-8','X-Live-Session':token||'','X-Live-Turn':String(turnId)},body:t},{turnId,speechEnd,mode:'typed',session});
    if(session!==generation||closed)return null;
    if(r.json.sessionToken)token=r.json.sessionToken;
    if(r.status!==200){emit({type:'error',status:r.status,reason:r.json.reason||'failed',turnId});return null;}
    return speak(r,{turnId,speechEnd,mode:'typed',session});
   };
   const p=chain.then(run,run);chain=p.catch(()=>{});return p;
  },
  // Learner pressed Talk: barge-in. Anything playing stops now.
  beginTalking(){if(player.isPlaying?.())interruptions.push(turn);player.stop();latest=turn+1;emit({type:'talking'});},
  // Learner released Talk: one final turn (audio/mp4 Blob).
  submit(blob,{speechEnd=now(),recordingMs,superseded=false}={}){
   const session=generation;
   const turnId=++turn;latest=superseded?turnId+1:turnId;
   const run=async()=>{
    if(session!==generation||closed)return null;
    if(turnId===latest)emit({type:'thinking',turnId});
    const r=await post('turn',{headers:{'Content-Type':'audio/mp4','X-Live-Session':token||'','X-Live-Turn':String(turnId),'X-Recording-Ms':String(Math.round(recordingMs||0))},body:blob},{turnId,speechEnd,session});
    if(session!==generation||closed)return null;
    if(r.json.sessionToken)token=r.json.sessionToken;
    if(r.status!==200){if(turnId===latest)emit({type:'error',status:r.status,reason:r.json.reason||'failed',turnId});return null;}
    return speak(r,{turnId,speechEnd,session});
   };
   const p=chain.then(run,run);chain=p.catch(()=>{});return p;
  },
  end(){closed=true;token=null;player.stop();emit({type:'ended'});},
  results:()=>results.slice(),
  // Barge-ins: the turn ids whose audio was playing when the learner began talking.
  interruptions:()=>interruptions.slice(),
 });
}

// Summary of measured end-to-end latencies (ms), real provider calls only.
export function latencySummary(entries){
 const xs=entries.filter(e=>Number.isFinite(e.endToEndMs)).map(e=>e.endToEndMs).sort((a,b)=>a-b);
 if(!xs.length)return null;
 const p=q=>xs[Math.min(xs.length-1,Math.ceil(q*xs.length)-1)];
 return {n:xs.length,p50:p(0.5),p90:p(0.9),p95:p(0.95),max:xs[xs.length-1]};
}

// Owner trial acceptance (#81 7414709458): one device's evidence, from this
// page's memory only. Holds no captions, transcripts or audio: decisions,
// timings and counts. The owner copies it into #81; nothing is sent.
//  - device: iPhone Safari is told apart from other iOS browsers (which use
//    the same engine but are not the acceptance target) and from desktop;
//  - handsFree: at least 3 spoken turns whose answer audio actually played;
//  - interruption: at least 1 barge-in, followed by a spoken turn that played;
//  - followUp: at least 2 consecutive spoken teaching turns that played
//    (the server carries the conversation history; whether the second
//    answer FOLLOWS the first is the owner's listening judgement, so it is
//    reported as needing confirmation, never as passed by code);
//  - latency: end of speech (last voiced frame) -> first audible playback,
//    measured with the page's monotonic clock on the device itself.
export function deviceClass(ua=''){
 const u=String(ua);
 const ios=/iPhone|iPod/.test(u);
 if(ios)return /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(u)||!/Safari\//.test(u)?'iphone-other-browser':'iphone-safari';
 if(/iPad|Android|Mobile/.test(u))return 'other-mobile';
 return 'desktop';
}
export function trialReport(entries,{userAgent='',interruptions=[],at=null}={}){
 const opening=(entries||[]).find(e=>e.mode==='open');
 const turns=(entries||[]).filter(e=>e.turnId>0);
 const spoken=turns.filter(e=>e.mode==='voice');
 const played=spoken.filter(e=>e.played);
 const cut=Array.isArray(interruptions)?interruptions:[];
 // A barge-in counts when a LATER spoken turn was answered aloud.
 const afterBargeIn=cut.some(id=>played.some(e=>e.turnId>id));
 let consecutiveTeach=0,best=0;
 for(const e of turns){if(e.mode==='voice'&&e.played&&e.decision==='teach'){consecutiveTeach++;best=Math.max(best,consecutiveTeach);}else if(e.mode==='voice')consecutiveTeach=0;}
 const latency=latencySummary(played);
 return {
  kind:'jeremiah-live-owner-trial',v:1,at,device:deviceClass(userAgent),
  turns:{spoken:spoken.length,spokenPlayed:played.length,typed:turns.filter(e=>e.mode==='typed').length,discarded:turns.filter(e=>e.discarded).length,
   decisions:turns.reduce((m,e)=>(m[e.decision||'none']=(m[e.decision||'none']||0)+1,m),{})},
  openingPlayback:opening?(opening.played?'played':'not-played'):'not-yet',
  interruptions:cut.length,
  latencyMs:latency,
  checks:{
   handsFree:played.length>=3?'pass':'not-yet',
   interruption:afterBargeIn?'pass':'not-yet',
   followUp:best>=2?'owner-to-confirm':'not-yet',
   latencyMeasured:latency?'measured':'not-yet',
  },
 };
}
