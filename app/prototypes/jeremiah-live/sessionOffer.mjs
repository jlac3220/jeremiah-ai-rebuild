// EXPERIMENT ONLY: pure server request contract. No API route or network call.
// Do not activate until authenticated owner-only exchange, budget and backend delegation exist.
// Provider strings come from protocol.mjs. The request shape (model, transport.sdp,
// delegation:{type:"client"}, client.data_channel.allowed_client_events) is
// documentation-confirmed, not live-validated; brokerCore.mjs still refuses to
// send it until the protocol gate opens. The browser may only close, mute and
// unmute: it can never send session.update or a delegation result.
import {LIVE_PROTOCOL} from './protocol.mjs';
export const LIVE_INSTRUCTIONS="You are Jeremiah, an AI Scripture teacher. Speak warmly, briefly and naturally. Listen while the learner speaks; respect interruption and time to think. This is a non-graded adult conversation about the Shema, not an assessment. Delegate every substantive doctrinal question, Scripture quotation or interpretation to the application teaching backend. Wait for its result before teaching; never invent Scripture, citations, or doctrine. If the backend is unavailable, say so. Do not assign scores, reveal assessed recall answers, change progress, or navigate on behalf of the learner. Remain within the approved lesson topic; offer to return to it if asked unrelated questions.";
export function buildLiveOffer(sdp) {
  if(typeof sdp!=="string" || sdp.length>65536 || !/^v=0\r?\n/.test(sdp) || !/^m=audio /m.test(sdp) || !/^m=application /m.test(sdp)) throw new Error("Invalid WebRTC offer");
  return {session:{model:LIVE_PROTOCOL.model,audio:{output:{voice:"marin"}},store:false,delegation:{type:LIVE_PROTOCOL.delegationType},instructions:LIVE_INSTRUCTIONS,client:{data_channel:{allowed_client_events:Object.values(LIVE_PROTOCOL.clientEvents)}}},transport:{type:"webrtc",sdp}};
}
