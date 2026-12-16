// Jeremiah Live trusted sideband adapter (assignment #81 7382533372).
// SERVER ONLY, DORMANT. The server attaches to a provider session it created
// so that it, not the browser, can end the session, read usage and relay
// delegation. No socket is opened at import time and nothing here reads
// process.env: the socket factory, key and URL are injected.
//
// Documentation-confirmed (protocol.mjs): session.close -> final
// session.closed{usage}; session.input_audio.mute/.unmute -> .muted/.unmuted;
// session.usage.updated{usage}. UNVERIFIED: the sideband URL/auth
// (protocol.sideband.url is null) and the delegation event names (null), so
// attachSideband() refuses until the protocol gate opens, and delegation relay
// stays off while either name is unknown.
import {LIVE_PROTOCOL,assertProtocolVerified,readUsage} from './protocol.mjs';

export const SIDEBAND_DEFAULTS=Object.freeze({openTimeoutMs:8000,closeTimeoutMs:8000,ackTimeoutMs:4000,maxMessageBytes:65536});

export function attachSideband({providerSessionId,apiKey,createSocket,protocol=LIVE_PROTOCOL,onDelegationRequest,onUsage=()=>{},onEnd=()=>{},setTimer=(fn,ms)=>setTimeout(fn,ms),clearTimer=id=>clearTimeout(id),config={}}={}){
 assertProtocolVerified(protocol);
 const cfg={...SIDEBAND_DEFAULTS,...config};
 if(typeof providerSessionId!=='string'||!providerSessionId)throw new Error('providerSessionId required');
 if(typeof apiKey!=='string'||!apiKey)throw new Error('Sideband key must be passed explicitly');
 if(typeof createSocket!=='function')throw new Error('Socket factory must be injected');
 if(typeof protocol.sideband?.url!=='function')throw new Error('Sideband URL is not verified');
 const EV=protocol.serverEvents,CL=protocol.clientEvents,DG=protocol.delegation||{};
 const relay=typeof onDelegationRequest==='function'&&typeof DG.requestEvent==='string'&&typeof DG.resultEvent==='string';
 const socket=createSocket(protocol.sideband.url(providerSessionId),{headers:{Authorization:'Bearer '+apiKey}});
 let open=false,ended=false,lastUsage=null,closed=null;const waiters=new Set();
 const settle=(w,value)=>{if(waiters.delete(w)){clearTimer(w.timer);w.resolve(value);}};
 const waitFor=(match,ms,onTimeout)=>new Promise(resolve=>{
  const w={match,resolve};w.timer=setTimer(()=>settle(w,onTimeout()),ms);waiters.add(w);
 });
 const finish=why=>{if(ended)return;ended=true;open=false;for(const w of [...waiters])settle(w,w.match({type:'__ended__',why}));onEnd({why,closed});};
 const opened=new Promise(resolve=>{
  const timer=setTimer(()=>resolve(false),cfg.openTimeoutMs);
  socket.addEventListener('open',()=>{clearTimer(timer);open=!ended;resolve(open);});
  socket.addEventListener('close',()=>{clearTimer(timer);resolve(false);finish('socket-closed');});
  socket.addEventListener('error',()=>{clearTimer(timer);resolve(false);});
 });
 const send=event=>{if(!open)return false;try{socket.send(JSON.stringify(event));return true;}catch{return false;}};
 socket.addEventListener('message',({data})=>{
  if(ended||typeof data!=='string'||data.length>cfg.maxMessageBytes)return;
  let event;try{event=JSON.parse(data);}catch{return;}
  if(!event||typeof event.type!=='string')return;
  if(event.type===EV.usage){const u=readUsage(event.usage,protocol);if(u){lastUsage=u;try{onUsage(u);}catch{}}}
  if(event.type===EV.closed)closed={usage:readUsage(event.usage,protocol)};
  for(const w of [...waiters]){const v=w.match(event);if(v!==undefined)settle(w,v);}
  if(relay&&event.type===DG.requestEvent)handleDelegation(event);
  if(event.type===EV.closed)finish('provider-closed');
 });
 async function handleDelegation(event){
  // The request id is echoed back; the question text goes to our vetted
  // teacher only. The provider never receives anything but its answer.
  let result;
  try{result=await onDelegationRequest(event);}catch{result=null;}
  if(result&&!ended)send({type:DG.resultEvent,...result});
 }
 async function ack(eventType,ackType){
  if(!(await opened)||!send({type:eventType}))return false;
  return waitFor(e=>e.type===ackType?true:e.type==='__ended__'?false:undefined,cfg.ackTimeoutMs,()=>false);
 }
 // Ends the provider session and waits for the final usage. ended:true only
 // when session.closed arrived; confirmed:true only if it carried full usage.
 async function close(){
  if(closed)return {confirmed:Boolean(closed.usage),ended:true,usage:closed.usage};
  if(!(await opened))return {confirmed:false,usage:null,reason:'sideband-unavailable'};
  const result=waitFor(e=>e.type===EV.closed||(e.type==='__ended__'&&closed)?{confirmed:Boolean(closed.usage),ended:true,usage:closed.usage}:e.type==='__ended__'?{confirmed:false,usage:null,reason:'sideband-lost'}:undefined,cfg.closeTimeoutMs,()=>({confirmed:false,usage:null,reason:'close-timeout'}));
  if(!send({type:CL.close}))return {confirmed:false,usage:null,reason:'send-failed'};
  const r=await result;
  try{socket.close();}catch{}
  return r;
 }
 return Object.freeze({
  opened,close,
  mute:()=>ack(CL.mute,EV.muted),
  unmute:()=>ack(CL.unmute,EV.unmuted),
  lastUsage:()=>lastUsage,
  relayEnabled:relay,
  detach(){try{socket.close();}catch{}finish('detached');},
 });
}
