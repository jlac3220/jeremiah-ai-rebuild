// Jeremiah Live: REAL transport for the owner screen (assignment #81 7382533372).
// Same interface as mockLiveTransport.js, but backed by the WebRTC lifecycle
// in prototypes/jeremiah-live/liveTransport.mjs. DORMANT: it can only start
// after the owner presses "Check real connection" AND the server answers that
// Live is available. Today no route is mounted, so that check always reports
// unavailable and this transport is never constructed in a build.
//
// Truthfulness: it reports only what the protocol confirms (connected via
// session.started, mute acknowledgements, end). Speech-activity and transcript
// event names are unverified, so it emits no speaking/overlap/caption events:
// the screen shows "listening" rather than inventing them.
import {createLiveConnection} from '../../../prototypes/jeremiah-live/liveTransport.mjs';

export const LIVE_ROUTE_PATH='/api/jeremiah-live';
const ERROR_REASONS=new Set(['startup-failed','startup-timeout','connection-lost','channel-closed','finalization-unconfirmed']);

// Asks the server whether Live is available. Never runs on its own: only
// from an explicit owner action. Anything but an explicit yes is a no.
export async function checkLiveAvailability({fetcher=globalThis.fetch,path=LIVE_ROUTE_PATH}={}){
 if(typeof fetcher!=='function')return {available:false,reason:'no-network'};
 let response;
 try{response=await fetcher(path,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'status'})});}
 catch{return {available:false,reason:'unreachable'};}
 if(response.status===404)return {available:false,reason:'gate-off'};
 if(response.status===401||response.status===403)return {available:false,reason:'owner-only'};
 let data=null;try{data=await response.json();}catch{data=null;}
 if(response.status===200&&data?.ok===true&&data.available===true)return {available:true};
 return {available:false,reason:'server-blocked',blockers:Array.isArray(data?.blockers)?data.blockers.slice(0,12).map(String):[]};
}

export function browserLiveAdapters({win=globalThis,fetcher=globalThis.fetch,path=LIVE_ROUTE_PATH}={}){
 const post=async body=>{
  const r=await fetcher(path,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await r.json().catch(()=>null);
  if(!r.ok||!data?.ok)throw new Error('Live server refused');
  return data;
 };
 return {
  getMicrophone:()=>win.navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}}),
  createPeer:()=>new win.RTCPeerConnection(),
  waitForIce:peer=>new Promise(resolve=>{
   if(peer.iceGatheringState==='complete')return resolve();
   const done=()=>{if(peer.iceGatheringState==='complete'){peer.removeEventListener('icegatheringstatechange',done);clearTimeout(t);resolve();}};
   const t=setTimeout(()=>{peer.removeEventListener('icegatheringstatechange',done);resolve();},4000);
   peer.addEventListener('icegatheringstatechange',done);
  }),
  exchangeOffer:async sdp=>{const d=await post({action:'open',sdp});return {sessionRef:d.sessionRef,sdp:d.sdp};},
  attachAudio:track=>{
   const el=win.document.createElement('audio');el.autoplay=true;el.srcObject=new win.MediaStream([track]);
   return ()=>{try{el.pause();}catch{/* already stopped */}el.srcObject=null;};
  },
  hangup:sessionRef=>post({action:'end',sessionRef}),
 };
}

export function createRealLiveTransport({emit,adapters,now=()=>Date.now(),setTimer,clearTimer}={}){
 if(typeof emit!=='function')throw new Error('emit required');
 let last={phase:'idle',muted:false},finished=false;
 const onState=s=>{
  if(finished)return;
  if(s.phase==='connected'&&last.phase!=='connected')emit({type:'connected',at:now()});
  if(s.muted!==last.muted)emit({type:s.muted?'mute':'unmute'});
  if(s.phase==='ended'){
   finished=true;
   const neverConnected=last.phase!=='connected'&&last.phase!=='closing';
   const failure=ERROR_REASONS.has(s.reason)?(neverConnected?'start-failed':'connection-lost'):null;
   if(failure)emit({type:'error',reason:failure});
   const reason=s.reason==='trial-expired'?'trial-expired'
    :failure?failure
    :last.phase==='closing'||(s.reason==='user-ended'&&last.phase==='connected')?'user-ended'
    :last.phase==='connected'?'connection-lost':'cancelled-before-connect';
   emit({type:'ended',reason,at:now()});
  }
  last=s;
 };
 const conn=createLiveConnection({...adapters,onState,...(setTimer&&clearTimer?{setTimer,clearTimer}:{})});
 return Object.freeze({
  mock:false,
  connect(){conn.start().catch(()=>{});},
  mute(){conn.mute();},
  unmute(){conn.unmute();},
  end(){conn.end('user-ended');},
 });
}
