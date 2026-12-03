// Jeremiah Live host composition (assignment #81 7382533372).
// SERVER ONLY, DORMANT, NOT MOUNTED. Wires the broker, provider client,
// trusted sideband, store and route handler together from EXPLICIT
// dependencies. It reads no environment, holds no key and opens no socket
// until an owner-approved session is created through a gate that is off.
//
// Per session the host keeps one trusted sideband open (in this process) to:
//  - relay delegation requests to the session's turn authorizer
//    (safety/liveSafety.mjs), which returns only validated or fixed text
//    (when the event names are verified; protocol.delegation is null today,
//    so relay stays off);
//  - learn the final usage from session.closed, however the session ends;
//  - end the session from the server (expiry watchdog, owner End).
// If this process dies, termination falls back to attaching a fresh sideband
// by session id, which is UNVERIFIED (see BLOCKERS.md, hosting).
import {createLiveBroker,TEACHER_UNAVAILABLE} from './brokerCore.mjs';
import {createLiveRouteHandler} from './liveRouteHandler.mjs';
import {LIVE_PROTOCOL} from './protocol.mjs';

export function createLiveHost({gate,authorize,store,providerClient,safety,newRef,clock,config,protocol=LIVE_PROTOCOL,parseDelegation,formatDelegationResult,setTimer,clearTimer,log=()=>{}}={}){
 const sidebands=new Map();
 const canRelay=typeof parseDelegation==='function'&&typeof formatDelegationResult==='function';
 const provider=providerClient&&{
  createSession:offer=>providerClient.createSession(offer),
  async terminate(providerSessionId){
   const held=sidebands.get(providerSessionId);
   if(held){const r=await held.close();if(r.ended||r.confirmed)return r;}
   return providerClient.terminate(providerSessionId);
  },
 };
 let broker;
 function onActivated({sessionRef,providerSessionId}){
  const sb=providerClient.sideband(providerSessionId,{
   onDelegationRequest:canRelay?async event=>{
    const request=parseDelegation(event);
    if(!request||typeof request.question!=='string')return null;
    const r=await broker.delegateTrusted({sessionRef,question:request.question});
    const result=r.ok?r.result:{status:'unavailable',answer:TEACHER_UNAVAILABLE,sources:[]};
    return formatDelegationResult(request,result);
   }:undefined,
   onEnd:({closed})=>{
    sidebands.delete(providerSessionId);
    if(closed)broker.providerEnded({sessionRef,usage:closed.usage}).catch(()=>log('live.provider-ended.failed',{ref:sessionRef}));
   },
  });
  sidebands.set(providerSessionId,sb);
 }
 broker=createLiveBroker({authorize,store,provider,safety,newRef,clock,config,protocol,onActivated:providerClient?onActivated:undefined,log,...(setTimer&&clearTimer?{setTimer,clearTimer}:{})});
 return Object.freeze({handle:createLiveRouteHandler({gate,broker}),broker,sweep:()=>broker.sweepExpired(),openSidebands:()=>sidebands.size});
}
