// Jeremiah Live provider protocol (issue #91, assignment #81 7381987874).
// EVERY provider-specific string lives here so it can be checked against the
// official reference in one place, before anything relies on it.
//
// STATUS: UNVERIFIED. During this slice the sandbox could not reach
// developers.openai.com or learn.microsoft.com (network policy). Only the facts
// listed in `corroborated` were confirmed by independent secondary sources
// (search results). Everything in `unverified` is the #92 draft contract and
// MUST be read against the official reference before a provider call is made.
// While `verified` is false the broker (brokerCore.mjs) refuses to build or
// send a provider request. This file never makes a network call.
export const LIVE_PROTOCOL=Object.freeze({
 verified:false,
 checkedAt:'2026-12-03',
 sources:Object.freeze([
  'https://developers.openai.com/api/docs/guides/live',
  'https://developers.openai.com/api/docs/guides/voice-webrtc?api=live',
  'https://developers.openai.com/api/reference/resources/live/methods/create',
  'https://developers.openai.com/api/docs/guides/live-conversations',
 ]),
 corroborated:Object.freeze([
  'POST /v1/live/sessions creates the session (WebRTC, WebSocket and SIP transports)',
  'model value gpt-live-1.1 exists (gpt-live-1 also listed)',
  'WebRTC: SDP offer goes in the request transport object; the response carries a session id and the SDP answer',
  'the browser sends its offer to the app server, which calls the provider with the key (no key in the browser)',
  'standby applies only to WebRTC sessions: about $0.02/min standby, $0.05/min active; backend model and tool usage are billed separately',
 ]),
 unverified:Object.freeze([
  'delegation:{type:"client"}: search examples show Responses delegation (delegation.responses to a backend model) instead',
  'when session.started fires on WebRTC (one secondary source ties it to the WebSocket session.start event)',
  'client event names session.close, session.input_audio.mute and session.input_audio.unmute, and the allowed_client_events field',
  'server event names session.input_audio.muted/unmuted, session.usage.updated (usage.seconds), session.closed (usage.seconds) and error',
  'speech activity, interruption, standby and transcript event names (none are relied upon yet)',
  'hangup endpoint for a server-side close of a provider session',
  'data channel label oai-events',
  'storage and retention behaviour of store:false',
 ]),
 endpoint:'/v1/live/sessions',
 model:'gpt-live-1.1',
 dataChannel:'oai-events',
 clientEvents:Object.freeze({close:'session.close',mute:'session.input_audio.mute',unmute:'session.input_audio.unmute'}),
 serverEvents:Object.freeze({
  started:'session.started',muted:'session.input_audio.muted',unmuted:'session.input_audio.unmuted',
  usage:'session.usage.updated',closed:'session.closed',error:'error',
 }),
});

export class ProtocolUnverifiedError extends Error{
 constructor(){super('Live provider protocol has not been verified against the official reference');this.code='protocol-unverified';}
}
// The one gate that every provider-facing path must call.
export function assertProtocolVerified(protocol=LIVE_PROTOCOL){
 if(protocol?.verified!==true)throw new ProtocolUnverifiedError();
 return protocol;
}
