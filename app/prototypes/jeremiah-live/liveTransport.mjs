// EXPERIMENT ONLY: injected WebRTC transport. No live endpoint, no auto-start.
// A trusted backend must enforce auth, spend reservation, expiry and hangup.
// Event names come from protocol.mjs (documentation-confirmed, not live-validated).
import {LIVE_PROTOCOL} from './protocol.mjs';
const EV=LIVE_PROTOCOL.serverEvents,CL=LIVE_PROTOCOL.clientEvents;
export function initialLiveState(){return {phase:"connecting",usageSeconds:0,finalUsageConfirmed:false,muted:false};}
export function reduceLiveEvent(state,event){
 if(!event || typeof event.type!=="string" || state.phase==="ended") return state;
 switch(event.type){
 case EV.started:return state.phase==="connecting"?{...state,phase:"connected"}:state;
 case EV.muted:return {...state,muted:true};
 case EV.unmuted:return {...state,muted:false};
 case EV.usage:return Number.isFinite(event.usage?.seconds)&&event.usage.seconds>=state.usageSeconds?{...state,usageSeconds:event.usage.seconds}:state;
 case EV.closed:return {...state,phase:"ended",finalUsageConfirmed:Number.isFinite(event.usage?.seconds)&&event.usage.seconds>=state.usageSeconds,usageSeconds:Number.isFinite(event.usage?.seconds)?Math.max(state.usageSeconds,event.usage.seconds):state.usageSeconds};
 case EV.error:return {...state,error:"Live session reported an error."};
 default:return state;
 }
}
export function createLiveConnection({getMicrophone,createPeer,waitForIce,exchangeOffer,attachAudio,hangup,onState=()=>{},setTimer=(fn,ms)=>setTimeout(fn,ms),clearTimer=id=>clearTimeout(id),trialMs=300000}){
 if(![getMicrophone,createPeer,waitForIce,exchangeOffer,attachAudio,hangup].every(x=>typeof x==="function"))throw new Error("Missing trusted transport adapters");
 if(!Number.isInteger(trialMs)||trialMs<1000||trialMs>300000)throw new Error("Invalid local trial limit");
 let state=initialLiveState(),peer=null,mic=null,channel=null,handle=null,disposed=false,closing=false,started=false,startInvoked=false,deadline=null,readyTimer=null,finalTimer=null,closingRemote=false,detachAudio=()=>{};
 const publish=next=>{state=next;onState({...state});};
 const releaseMic=()=>{for(const track of mic?.getTracks?.()||[]){try{track.stop()}catch{}}mic=null;};
 const requestHangup=()=>{if(handle&&!closingRemote&&!state.finalUsageConfirmed){closingRemote=true;Promise.resolve().then(()=>hangup(handle)).catch(()=>{});}};
 function dispose(reason){
  if(disposed){requestHangup();return;}
  disposed=true;closing=true;clearTimer(deadline);clearTimer(readyTimer);clearTimer(finalTimer);releaseMic();
  try{detachAudio()}catch{}try{channel?.close()}catch{}try{peer?.close()}catch{}
  // A graceful close keeps why it began (e.g. trial-expired); closeIssue records how it ended.
  if(state.phase!=="ended"){const graceful=state.phase==="closing"&&state.reason;publish({...state,phase:"ended",reason:graceful?state.reason:reason,...(graceful&&reason!==state.reason?{closeIssue:reason}:{}),finalUsageConfirmed:false});}
  requestHangup();
 }
 function end(reason="user-ended"){
  if(disposed||closing)return;
  closing=true;releaseMic();try{detachAudio()}catch{}
  if(channel?.readyState==="open"&&started){
   publish({...state,phase:"closing",reason});
   try{channel.send(JSON.stringify({type:CL.close}));finalTimer=setTimer(()=>dispose("finalization-unconfirmed"),3000);return;}catch{}
  }
  dispose(reason);
 }
 async function start(){
  if(startInvoked||disposed)throw new Error("Connection is single use");
  startInvoked=true;
  // Local cap is not a server-enforced spending limit. The injected exchange
  // must independently authenticate and reserve/expire the remote session.
  deadline=setTimer(()=>end("trial-expired"),trialMs);
  readyTimer=setTimer(()=>dispose("startup-timeout"),20000);
  try{
   const captured=await getMicrophone();
   if(disposed||closing){for(const t of captured.getTracks())t.stop();return;}
   mic=captured;if(!mic.getAudioTracks().length)throw new Error("No microphone track");
   if(state.localMuted)for(const track of mic.getAudioTracks())track.enabled=false;
   peer=createPeer();
   for(const track of mic.getAudioTracks())peer.addTrack(track,mic);
   peer.addEventListener("track",event=>{if(!disposed&&!closing&&event.track.kind==="audio"){try{detachAudio()}catch{}detachAudio=attachAudio(event.track)||(()=>{});}});
   peer.addEventListener("connectionstatechange",()=>{if(["failed","closed","disconnected"].includes(peer.connectionState)&&!disposed)dispose("connection-lost");});
   channel=peer.createDataChannel(LIVE_PROTOCOL.dataChannel);
   channel.addEventListener("close",()=>{if(!disposed)dispose("channel-closed");});
   channel.addEventListener("message",({data})=>{
    if(disposed)return;
    let event;try{event=JSON.parse(data)}catch{return;}
    if(event.type===EV.started){if(closing)return;started=true;clearTimer(readyTimer);}
    const next=reduceLiveEvent(state,event);if(next!==state)publish(next);
    if(event.type===EV.closed)dispose("provider-closed");
   });
   await peer.setLocalDescription(await peer.createOffer());if(disposed||closing)return;
   await waitForIce(peer);if(disposed||closing)return;
   const result=await exchangeOffer(peer.localDescription.sdp);
   handle=result?.sessionRef;
   if(typeof handle!=="string"||!handle||typeof result?.sdp!=="string"||!result.sdp)throw new Error("Invalid trusted exchange result");
   if(disposed||closing){requestHangup();return;}
   await peer.setRemoteDescription({type:"answer",sdp:result.sdp});
  }catch{dispose("startup-failed");}
 }
 // Mute is local FIRST: the microphone track is disabled immediately, so
 // nothing is sent even before the provider acknowledges (documentation:
 // server mute alone does not stop reflection to the sideband). The
 // muted/unmuted acknowledgement then updates state.
 function setMuted(muted){
  if(disposed||closing)return false;
  for(const track of mic?.getAudioTracks?.()||[]){try{track.enabled=!muted;}catch{}}
  if(channel?.readyState==="open"&&started){try{channel.send(JSON.stringify({type:muted?CL.mute:CL.unmute}));}catch{}}
  publish({...state,muted,localMuted:muted});
  return true;
 }
 return {start,end,dispose,mute:()=>setMuted(true),unmute:()=>setMuted(false),getState:()=>({...state})};
}
