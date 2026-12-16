// Jeremiah Live latency stages (assignment #81 7383626537).
// One record per learner turn. Every timestamp is in milliseconds from ONE
// monotonic source (performance.now() for real runs, a virtual clock for
// mock runs) and is never mixed with wall-clock time. A stage that a turn does
// not pass through (for example teacher generation on a fixed redirect) is
// null, never zero.
export const STAGES=Object.freeze([
 'speechEnd',            // learner actually stopped speaking (known from the audio fixture)
 'endpoint',             // end-of-turn detected (VAD silence hangover)
 'finalTranscript',      // final transcript available to the server
 'classify',             // deterministic input classification done
 'inputModeration',      // model input moderation done
 'retrieval',            // deterministic retrieval from the pinned corpus done
 'teacher',              // complete teaching answer received (validation needs all of it)
 'evidenceAuthorization',// deterministic answer validation done
 'outputModeration',     // model output moderation done
 'authorized',           // single-use authorization minted (or fixed script chosen)
 'ttsFirstBytes',        // first playable audio bytes available
 'audioOnset',           // audio actually starts (device; see SOURCE for real runs)
]);
// Authorizer trace step -> stage name.
export const STEP_STAGE=Object.freeze({classify:'classify','input-moderation':'inputModeration',retrieval:'retrieval',teacher:'teacher',validate:'evidenceAuthorization','output-moderation':'outputModeration'});
// The source of every figure is declared, so mock and real numbers can never
// be confused in a report.
export const SOURCE=Object.freeze({MEASURED_OFFLINE:'measured-offline',MOCK:'mock-synthetic',REAL:'real-provider'});

export function createStageRecord({turnId,scenario,variant,cold,source}){
 if(!Object.values(SOURCE).includes(source))throw new Error('Latency record needs a declared source');
 const t=Object.fromEntries(STAGES.map(s=>[s,null]));
 return {turnId,scenario,variant,cold:Boolean(cold),source,t,marks:[],decision:null,played:false,
  mark(stage,at){if(!STAGES.includes(stage))throw new Error('Unknown stage '+stage);if(t[stage]===null)t[stage]=at;this.marks.push([stage,at]);},
 };
}
// Speech end -> audio onset; null when nothing played.
export const totalMs=r=>r.t.audioOnset===null||r.t.speechEnd===null?null:r.t.audioOnset-r.t.speechEnd;
// Duration of each present stage from the previous present stage.
export function stageDurations(r){
 const out={};let prev=null;
 for(const s of STAGES){const v=r.t[s];if(v===null)continue;if(prev!==null)out[s]=v-prev;prev=v;}
 return out;
}
// Nearest-rank percentile on a copy (no interpolation, so every reported
// value is an observed value).
export function percentile(values,p){
 const xs=values.filter(v=>typeof v==='number'&&Number.isFinite(v)).sort((a,b)=>a-b);
 if(!xs.length)return null;
 const rank=Math.max(1,Math.ceil(p/100*xs.length));
 return xs[Math.min(rank,xs.length)-1];
}
export function summarize(values){
 const xs=values.filter(v=>typeof v==='number'&&Number.isFinite(v));
 return {n:xs.length,p50:percentile(xs,50),p90:percentile(xs,90),p95:percentile(xs,95),max:xs.length?Math.max(...xs):null};
}
// Engineering targets from the owner request (not release criteria).
export const TARGETS=Object.freeze({p50Ms:1500,p95Ms:3000});
export const meetsTargets=s=>s.p50!==null&&s.p95!==null&&s.p50<=TARGETS.p50Ms&&s.p95<=TARGETS.p95Ms;
