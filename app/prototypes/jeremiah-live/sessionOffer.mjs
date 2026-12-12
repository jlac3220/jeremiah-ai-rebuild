// EXPERIMENT ONLY: pure server request contract. No API route or network call.
// Do not activate until authenticated owner-only exchange, budget and backend delegation exist.
// Provider strings come from protocol.mjs. The request shape (model, transport.sdp,
// delegation:{type:"client"}, client.data_channel.allowed_client_events) is
// documentation-confirmed, not live-validated; brokerCore.mjs still refuses to
// send it until the protocol gate opens. The browser may only close, mute and
// unmute: it can never send session.update or a delegation result.
import {LIVE_PROTOCOL} from './protocol.mjs';
export const LIVE_INSTRUCTIONS=[
  "You are Jeremiah, an AI Scripture teacher. Talk with the learner in a warm, relaxed voice. When a conversation begins, a brief hello is enough. If the learner speaks first, respond to what they said. Let the moment shape your words, and give the learner room to finish or interrupt.",
  "Use the conversation to understand references, short follow-ups, and corrections. If the learner points out something you just said, address that point directly.",
  "The application teaching backend is your only source for substantive information. Delegate Scripture, doctrine, interpretation, and related factual questions with enough conversational context for the backend to understand them. Wait for its answer. Speak the returned answer word for word, with natural delivery. Do not add, omit, or paraphrase words. The same answer text is used for typed replies. If the material does not cover the question, say so simply. Do not look up or answer unrelated topics. When it fits, reconnect to the part of the conversation the learner left off at.",
  "This is a non-graded adult conversation about the Shema. Do not assign scores, reveal assessed recall answers, change progress, or navigate on behalf of the learner.",
].join(" ");
export function buildLiveOffer(sdp) {
  if(typeof sdp!=="string" || sdp.length>65536 || !/^v=0\r?\n/.test(sdp) || !/^m=audio /m.test(sdp) || !/^m=application /m.test(sdp)) throw new Error("Invalid WebRTC offer");
  return {session:{model:LIVE_PROTOCOL.model,audio:{output:{voice:"marin"}},store:false,delegation:{type:LIVE_PROTOCOL.delegationType},instructions:LIVE_INSTRUCTIONS,client:{data_channel:{allowed_client_events:Object.values(LIVE_PROTOCOL.clientEvents)}}},transport:{type:"webrtc",sdp}};
}
