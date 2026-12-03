// Server-signed voice-preview session continuity (assignment #81 7383683310).
// Serverless requests can land on different instances, so the turn
// authorizer's state (turn counter, trusted history, safety mode) travels
// with the client as an HMAC-signed token. The client cannot author or edit
// it: any change breaks the signature, and the authorizer then refuses the
// turn. The token holds only what the learner already heard or said in a
// non-disclosure teaching turn; disclosure text is never in authorizer state.
// Nothing is written to a server store, so no transcript is retained.
import {createHmac,timingSafeEqual,randomUUID} from 'node:crypto';

export const TOKEN_LIMITS=Object.freeze({maxChars:16000,ttlMs:30*60*1000});
const b64=s=>Buffer.from(s).toString('base64url');
const sign=(secret,value)=>createHmac('sha256',secret).update('jeremiah-live-voice-v1.'+value).digest('base64url');
const usable=secret=>typeof secret==='string'&&secret.length>=32;

export function newSessionId(){return 'lv_'+randomUUID();}
// principal: a stable, non-secret id for who opened the session (owner
// session id or a fixed owner marker). A token is only valid for it.
export function sealSession({secret,sessionId,principal,state,now=Date.now(),ttlMs=TOKEN_LIMITS.ttlMs}){
 if(!usable(secret))throw Object.assign(new Error('signing unavailable'),{code:'signing_missing'});
 const value=b64(JSON.stringify({v:1,sid:sessionId,p:principal,exp:now+ttlMs,state}));
 const token=value+'.'+sign(secret,value);
 if(token.length>TOKEN_LIMITS.maxChars)throw Object.assign(new Error('session too large'),{code:'session_too_large'});
 return token;
}
export function openSession({secret,token,principal,now=Date.now()}){
 if(!usable(secret)||typeof token!=='string'||token.length>TOKEN_LIMITS.maxChars)return null;
 const i=token.lastIndexOf('.');if(i<=0)return null;
 const value=token.slice(0,i),sig=token.slice(i+1),expect=sign(secret,value);
 if(sig.length!==expect.length||!timingSafeEqual(Buffer.from(sig),Buffer.from(expect)))return null;
 let data;try{data=JSON.parse(Buffer.from(value,'base64url').toString());}catch{return null;}
 if(data?.v!==1||typeof data.sid!=='string'||data.p!==principal||!(data.exp>now))return null;
 return {sessionId:data.sid,state:data.state??null};
}
