// Jeremiah Live provider protocol (issue #91; assignments #81 7381987874, 7382533372).
// EVERY provider-specific string lives here so it can be checked against the
// official reference in one place. This file never makes a network call.
//
// Three levels of evidence, never mixed:
//  - documentationConfirmed: read in the official OpenAI docs by ChatGPT on
//    2026-12-03 (#81 7382120603 / #91 7382121669, line references kept below).
//    Claude's sandbox could not reach developers.openai.com; these are taken
//    from that check, NOT from a live call.
//  - liveValidated: confirmed by a real, owner-approved session. EMPTY: no
//    paid trial has been authorized or run.
//  - unverified: everything the code still depends on that nobody has read in
//    the official reference. Each such field is null or isolated below.
//
// Hard gate: assertProtocolVerified() passes only when `verified` is true AND
// the unverified list is empty. Flipping `verified` alone cannot open it.
const DOCS=Object.freeze({
 create:'https://developers.openai.com/api/reference/resources/live/methods/create',
 webrtc:'https://developers.openai.com/api/docs/guides/voice-webrtc?api=live',
 sideband:'https://developers.openai.com/api/reference/resources/live/sideband-websocket',
 conversations:'https://developers.openai.com/api/docs/guides/live-conversations',
 hangup:'https://developers.openai.com/api/reference/resources/live/subresources/sessions/methods/hangup',
 overview:'https://developers.openai.com/api/docs/guides/live',
});
export const LIVE_PROTOCOL=Object.freeze({
 verified:false,
 checkedAt:'2026-12-03',
 sources:Object.freeze(Object.values(DOCS)),
 documentationConfirmed:Object.freeze([
  'POST /v1/live/sessions with a JSON body; WebRTC SDP offer in transport.sdp; 201 response carries session.id and transport.sdp ('+DOCS.webrtc+' L2022-2080)',
  'delegation:{type:"client"} is valid and routes delegation to the application backend; Responses delegation is an alternative ('+DOCS.create+' L812-822)',
  'session.client.data_channel.allowed_client_events is an array of event names; allowed_server_events also exists ('+DOCS.create+' L768-774)',
  'browser creates data channel "oai-events" before the offer, waits for ICE, applies the SDP answer, then awaits session.started; the client never sends session.start ('+DOCS.webrtc+' L2105-2121)',
  'audio travels as WebRTC media tracks, not audio-delta events ('+DOCS.webrtc+')',
  'mute/unmute: client events session.input_audio.mute / .unmute, acknowledged by session.input_audio.muted / .unmuted; disable the local track too, server mute alone does not stop reflection to the sideband ('+DOCS.sideband+' L670-709, L6600-6635)',
  'session.usage.updated and session.closed carry usage.seconds, usage.active_seconds, usage.paused_seconds ('+DOCS.sideband+' L7580-7661)',
  'end: send session.close and await the final session.closed; a missing session.closed means usage is unconfirmed; disable the microphone immediately; never retry automatically ('+DOCS.conversations+' L2329-2349)',
  'REST POST /v1/live/sessions/{id}/hangup is documented for SIP calls; it is NOT a WebRTC termination path ('+DOCS.hangup+' L578-597)',
 ]),
 liveValidated:Object.freeze([]),
 unverified:Object.freeze([
  'sideband WebSocket URL and authentication for attaching to an existing WebRTC session by id (sideband.url is null)',
  'whether a sideband can be attached at any time (stateless termination) or only while the session starts',
  'that a sideband session.close also tears down the browser WebRTC peer, and how fast billing stops',
  'any provider-side maximum session duration or idle expiry for WebRTC (enforceable termination if our server is down)',
  'client-delegation request/result event names and payloads (delegation.* are null)',
  'speech activity, interruption, standby and transcript event names (none are relied upon)',
  'shape of the error event',
  'whether usage.paused_seconds is billed at the standby rate (settlement bills it at the ACTIVE rate until confirmed)',
  'how backend/delegation charges are reported in usage (settlement adds our own backend allowance)',
  'storage and retention behaviour of store:false',
  'any way to hold or approve model output audio (and captions) on the server BEFORE it plays to the learner; nothing documented found: WebRTC audio goes provider -> browser directly (prePlaybackAuthorization is false)',
  'any session option that forbids the voice model from speaking content it did not receive from client delegation (instructions are not enforcement)',
  'server-side access to final learner transcripts in time to classify input before the model responds',
 ]),
 endpoint:'/v1/live/sessions',
 model:'gpt-live-1.1',
 dataChannel:'oai-events',
 delegationType:'client',
 clientEvents:Object.freeze({close:'session.close',mute:'session.input_audio.mute',unmute:'session.input_audio.unmute'}),
 serverEvents:Object.freeze({
  started:'session.started',muted:'session.input_audio.muted',unmuted:'session.input_audio.unmuted',
  usage:'session.usage.updated',closed:'session.closed',error:'error',
 }),
 // Paths inside the 201 response body.
 createResponse:Object.freeze({sessionId:['session','id'],sdp:['transport','sdp']}),
 // Field names inside event.usage.
 usageFields:Object.freeze({seconds:'seconds',active:'active_seconds',paused:'paused_seconds'}),
 // UNVERIFIED: left null so nothing can silently depend on a guess.
 sideband:Object.freeze({url:null}),
 delegation:Object.freeze({requestEvent:null,resultEvent:null}),
 // Learner safety (#81 7383105978): direct generative audio may reach the
 // learner only if the server can authorize it before playback. Nothing in
 // the documentation-confirmed list provides that, so this stays false and
 // the broker refuses to open a session. Only a reviewed change backed by
 // the official reference AND a live validation may set it.
 prePlaybackAuthorization:false,
 // SIP only (documentation-confirmed). Kept here so tests can prove it is never used for WebRTC.
 sipHangupPath:'/v1/live/sessions/{id}/hangup',
});

export class ProtocolUnverifiedError extends Error{
 constructor(){super('Live provider protocol has not been verified against the official reference');this.code='protocol-unverified';}
}
// The one gate that every provider-facing path must call.
export function assertProtocolVerified(protocol=LIVE_PROTOCOL){
 if(protocol?.verified!==true||!Array.isArray(protocol.unverified)||protocol.unverified.length!==0)throw new ProtocolUnverifiedError();
 return protocol;
}
export const protocolVerified=(protocol=LIVE_PROTOCOL)=>{try{assertProtocolVerified(protocol);return true;}catch{return false;}};

const pick=(obj,path)=>path.reduce((v,k)=>v==null?undefined:v[k],obj);
export function readCreateResponse(body,protocol=LIVE_PROTOCOL){
 return {sessionId:pick(body,protocol.createResponse.sessionId),sdp:pick(body,protocol.createResponse.sdp)};
}
// Provider usage -> our usage shape. Returns null unless every field is a
// finite non-negative number (missing usage is never treated as zero).
export function readUsage(usage,protocol=LIVE_PROTOCOL){
 const f=protocol.usageFields,ok=v=>Number.isFinite(v)&&v>=0;
 const seconds=usage?.[f.seconds],active=usage?.[f.active],paused=usage?.[f.paused];
 if(!ok(seconds)||!ok(active)||!ok(paused))return null;
 return {seconds,activeSeconds:active,pausedSeconds:paused};
}
