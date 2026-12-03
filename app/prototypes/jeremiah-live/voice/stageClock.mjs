// Monotonic per-turn stage clock (assignment #81 7383683310; shared stage
// names with the latency benchmark, #81 7383626537).
// Uses performance.now(): monotonic, immune to wall-clock jumps. Offsets are
// milliseconds since the server received the learner's final audio (the
// `endpoint` stage). Client-side stages (speechEnd, audioOnset) are measured
// on the browser's own monotonic clock and are never mixed with these.
export const VOICE_STAGES=Object.freeze([
 'endpoint',            // server has the learner's complete final turn
 'transcriptFinal',     // speech recognition returned the final transcript
 'inputModerationEnd',  // restrictive input moderation finished
 'retrievalEnd',        // pinned-corpus retrieval done; teacher starting
 'teacherEnd',          // teacher returned a structured answer
 'outputModerationEnd', // output moderation finished
 'authorized',          // turn authorizer minted (or refused) the authorization
 'ttsRequest',          // speech channel redeemed the text; TTS requested
 'ttsFirstBytes',       // first audio bytes from TTS
 'ttsComplete',         // full audio clip ready
 'responseReady',       // response body built
]);
const now=()=>performance.now();
export function createStageClock(clock=now){
 const t0=clock();const marks={endpoint:0};
 return Object.freeze({
  mark(stage){if(!VOICE_STAGES.includes(stage))throw new Error('Unknown stage '+stage);if(!(stage in marks))marks[stage]=Math.round((clock()-t0)*10)/10;return marks[stage];},
  has:stage=>stage in marks,
  elapsed:()=>clock()-t0,
  snapshot:()=>Object.freeze({...marks}),
 });
}
// Durations between consecutive recorded stages, for reports.
export function stageDurations(marks){
 const out={};let prev='endpoint';
 for(const s of VOICE_STAGES.slice(1))if(s in marks){out[prev+'→'+s]=Math.round((marks[s]-marks[prev])*10)/10;prev=s;}
 return out;
}
