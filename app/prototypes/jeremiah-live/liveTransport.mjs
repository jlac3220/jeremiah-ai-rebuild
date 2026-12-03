// EXPERIMENT ONLY: injected WebRTC transport. No live endpoint, no auto-start.
// A trusted backend must enforce auth, spend reservation, expiry and hangup.
export function initialLiveState(){return {phase:"connecting",usageSeconds:0,finalUsageConfirmed:false,muted:false};}
export function reduceLiveEvent(state,event){
 if(!event || typeof event.type!=="string" || state.phase==="ended") return state;
 switch(event.type){
 case "session.started":return state.phase==="connecting"?{...state,phase:"connected"}:state;
 case "session.input_audio.muted":return {...state,muted:true};
 case "session.input_audio.unmuted":return {...state,muted:false};
 case "session.usage.updated":return Number.isFinite(event.usage?.seconds)&&event.usage.seconds>=state.usageSeconds?{...state,usageSeconds:event.usage.seconds}:state;
 case "session.closed":return {...state,phase:"ended",finalUsageConfirmed:Number.isFinite(event.usage?.seconds)&&event.usage.seconds>=state.usageSeconds,usageSeconds:Number.isFinite(event.usage?.seconds)?Math.max(state.usageSeconds,event.usage.seconds):state.usageSeconds};
 case "error":return {...state,error:"Live session reported an error."};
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
  if(state.phase!=="ended")publish({...state,phase:"ended",reason,finalUsageConfirmed:false});
  requestHangup();
 }
 function end(reason="user-ended"){
  if(disposed||closing)return;
  closing=true;releaseMic();try{detachAudio()}catch{}
  if(channel?.readyState==="open"&&started){
   publish({...state,phase:"closing"});
   try{channel.send(JSON.stringify({type:"session.close"}));finalTimer=setTimer(()=>dispose("finalization-unconfirmed"),3000);return;}catch{}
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
   mic=captured;if(!mic.getAudioTracks().length)throw new Error("No microphone track");peer=createPeer();
   for(const track of mic.getAudioTracks())peer.addTrack(track,mic);
   peer.addEventListener("track",event=>{if(!disposed&&!closing&&event.track.kind==="audio"){try{detachAudio()}catch{}detachAudio=attachAudio(event.track)||(()=>{});}});
   peer.addEventListener("connectionstatechange",()=>{if(["failed","closed","disconnected"].includes(peer.connectionState)&&!disposed)dispose("connection-lost");});
   channel=peer.createDataChannel("oai-events");
   channel.addEventListener("close",()=>{if(!disposed)dispose("channel-closed");});
   channel.addEventListener("message",({data})=>{
    if(disposed)return;
    let event;try{event=JSON.parse(data)}catch{return;}
    if(event.type==="session.started"){if(closing)return;started=true;clearTimer(readyTimer);}
    const next=reduceLiveEvent(state,event);if(next!==state)publish(next);
    if(event.type==="session.closed")dispose("provider-closed");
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
 return {start,end,dispose,getState:()=>({...state})};
}
