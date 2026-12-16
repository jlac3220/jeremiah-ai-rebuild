// Jeremiah Live provider client (assignment #81 7382533372).
// SERVER ONLY, DORMANT. Implements the broker's provider interface:
//   createSession(offer) -> {providerSessionId, sdp}
//   terminate(providerSessionId) -> {confirmed, usage, reason?}
// Nothing is called at import time. There is no default key, fetch, socket or
// base URL from process.env or globals: each must be passed explicitly, and
// every call re-checks the protocol gate (currently closed).
//
// Termination: the REST /hangup endpoint is documented for SIP only, so it is
// never used here. A WebRTC session is ended over the trusted sideband with
// session.close, and usage is confirmed only by the final session.closed.
import {LIVE_PROTOCOL,assertProtocolVerified,readCreateResponse} from './protocol.mjs';
import {attachSideband} from './sideband.mjs';

const MAX_BODY_BYTES=262144;
export function createLiveProviderClient({apiKey,fetcher,createSocket,baseUrl='https://api.openai.com',protocol=LIVE_PROTOCOL,setTimer,clearTimer,sidebandConfig}={}){
 if(typeof apiKey!=='string'||!apiKey)throw new Error('Provider key must be passed explicitly');
 if(typeof fetcher!=='function')throw new Error('fetch must be injected');
 if(typeof createSocket!=='function')throw new Error('Sideband socket factory must be injected');
 if(typeof baseUrl!=='string'||!/^https:\/\/[^/]+$/.test(baseUrl))throw new Error('Provider base URL must be an https origin');
 const timers=setTimer&&clearTimer?{setTimer,clearTimer}:{};

 async function createSession(offer){
  assertProtocolVerified(protocol);
  if(offer?.transport?.type!=='webrtc'||typeof offer.transport.sdp!=='string')throw new Error('Invalid offer');
  let response;
  try{
   response=await fetcher(baseUrl+protocol.endpoint,{method:'POST',headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json'},body:JSON.stringify(offer)});
  }catch{throw Object.assign(new Error('Provider unreachable'),{code:'provider-network'});}
  // Only the status code leaves this function on failure: never the body,
  // which could echo request content.
  if(response?.status!==201)throw Object.assign(new Error('Provider refused session'),{code:'provider-http',status:response?.status});
  let body;
  try{const text=await response.text();if(text.length>MAX_BODY_BYTES)throw new Error();body=JSON.parse(text);}
  catch{throw Object.assign(new Error('Unreadable provider response'),{code:'provider-response'});}
  const {sessionId,sdp}=readCreateResponse(body,protocol);
  if(typeof sessionId!=='string'||!sessionId||typeof sdp!=='string'||!/^v=0\r?\n/.test(sdp))
   throw Object.assign(new Error('Provider response missing session id or SDP answer'),{code:'provider-response',providerSessionId:typeof sessionId==='string'&&sessionId?sessionId:undefined});
  return {providerSessionId:sessionId,sdp};
 }

 // Attaches a fresh sideband by session id and ends the session. Stateless,
 // so the expiry watchdog can run it from any server instance, IF the
 // provider allows attaching at any time (unverified; see protocol.mjs).
 async function terminate(providerSessionId){
  assertProtocolVerified(protocol);
  let sideband;
  try{sideband=attachSideband({providerSessionId,apiKey,createSocket,protocol,config:sidebandConfig,...timers});}
  catch{return {confirmed:false,usage:null,reason:'sideband-unavailable'};}
  try{return await sideband.close();}
  finally{sideband.detach();}
 }

 function sideband(providerSessionId,handlers={}){
  return attachSideband({providerSessionId,apiKey,createSocket,protocol,config:sidebandConfig,...timers,...handlers});
 }
 return Object.freeze({createSession,terminate,sideband});
}
