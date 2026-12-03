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
// Timing (browser monotonic clock, performance.now): speechEnd is when the
// learner releases Talk; audioOnset is the audio element's first 'playing'
// event. endToEndMs = audioOnset - speechEnd, the number the owner asked for.
const ENDPOINT='/api/jeremiah/live-voice';
export function base64ToBytes(b64){const bin=atob(b64);const out=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i);return out;}

export function createVoicePreviewClient({fetchImpl=(...a)=>fetch(...a),now=()=>performance.now(),player,emit=()=>{}}={}){
 if(!player||typeof player.play!=='function'||typeof player.stop!=='function')throw new Error('player required');
 let token=null,turn=0,latest=0,chain=Promise.resolve(),closed=false;
 const results=[];
 async function post(action,{headers={},body}={}){
  const r=await fetchImpl(ENDPOINT+'?action='+action,{method:'POST',credentials:'same-origin',headers,body});
  let json=null;try{json=await r.json();}catch{/* non-JSON body */}
  return {status:r.status,json:json||{}};
 }
 async function speak(r,{turnId,speechEnd}){
  const entry={turnId,decision:r.json.decision,captions:r.json.captions,heard:r.json.heard,sources:r.json.sources||[],server:r.json.timing||null,speechEnd,audioOnset:null,endToEndMs:null,played:false};
  results.push(entry);
  if(!r.json.audio){emit({type:'answer',entry});return entry;}
  if(turnId!==latest||closed){entry.discarded=true;emit({type:'discarded',entry});return entry;}
  emit({type:'answer',entry});
  await player.play(base64ToBytes(r.json.audio.base64),{onPlaying:()=>{
   entry.audioOnset=now();entry.played=true;
   if(speechEnd!=null)entry.endToEndMs=Math.round(entry.audioOnset-speechEnd);
   emit({type:'onset',entry});
  }});
  return entry;
 }
 return Object.freeze({
  async status(){const r=await fetchImpl(ENDPOINT+'?action=status',{method:'GET',credentials:'same-origin'});let j={};try{j=await r.json();}catch{/* non-JSON body */}return {status:r.status,...j};},
  async open(){
   const r=await post('open',{headers:{'Content-Type':'application/json'},body:'{}'});
   if(r.status!==200){emit({type:'error',status:r.status,reason:r.json.reason||'failed',blockers:r.json.blockers});return null;}
   token=r.json.sessionToken;
   return speak(r,{turnId:0,speechEnd:null});
  },
  // Learner pressed Talk: barge-in. Anything playing stops now.
  beginTalking(){player.stop();latest=turn+1;emit({type:'talking'});},
  // Learner released Talk: one final turn (audio/mp4 Blob).
  submit(blob,{speechEnd=now(),recordingMs}={}){
   const turnId=++turn;latest=turnId;
   const run=async()=>{
    if(closed)return null;
    emit({type:'thinking',turnId});
    const r=await post('turn',{headers:{'Content-Type':'audio/mp4','X-Live-Session':token||'','X-Live-Turn':String(turnId),'X-Recording-Ms':String(Math.round(recordingMs||0))},body:blob});
    if(r.json.sessionToken)token=r.json.sessionToken;
    if(r.status!==200){emit({type:'error',status:r.status,reason:r.json.reason||'failed',turnId});return null;}
    return speak(r,{turnId,speechEnd});
   };
   const p=chain.then(run,run);chain=p.catch(()=>{});return p;
  },
  end(){closed=true;token=null;player.stop();emit({type:'ended'});},
  results:()=>results.slice(),
 });
}

// Summary of measured end-to-end latencies (ms), real provider calls only.
export function latencySummary(entries){
 const xs=entries.filter(e=>Number.isFinite(e.endToEndMs)).map(e=>e.endToEndMs).sort((a,b)=>a-b);
 if(!xs.length)return null;
 const p=q=>xs[Math.min(xs.length-1,Math.ceil(q*xs.length)-1)];
 return {n:xs.length,p50:p(0.5),p90:p(0.9),p95:p(0.95),max:xs[xs.length-1]};
}
