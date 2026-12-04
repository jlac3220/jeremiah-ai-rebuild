// Streaming vs turn-based transcription: labeled offline comparison
// (assignment #81 7418310357). OFFLINE: no network, no key, no paid call.
// Deterministic: the same --seeds gives the same report. Run from app/:
//   node prototypes/jeremiah-live/bench-stt-compare.mjs [--seeds 40] [--json out.json] [--md out.md]
// Every latency and level is a planning ASSUMPTION (see STT_PATH_ASSUMPTIONS,
// MOCK_ASSUMPTIONS and LEVEL_ASSUMPTIONS); only the pipeline's shape and the
// relative difference between paths are meaningful. Source: mock-synthetic.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {simulateScene,PATHS,STT_PATH_ASSUMPTIONS} from './stt-compare/simulate.mjs';
import {SCENES,LEVEL_ASSUMPTIONS} from './stt-compare/scenes.mjs';
import {MOCK_ASSUMPTIONS} from './latency/mockProviders.mjs';

// 'current' is what the owner trial ran. 'candidate' is evaluated here only;
// the live client is unchanged.
export const DETECTORS=Object.freeze({
 current:Object.freeze({}),
 candidate:Object.freeze({bargeInGapMs:100,adaptFloorDuringPlayback:false}),
});

const pct=(xs,p)=>{if(!xs.length)return null;const s=[...xs].sort((a,b)=>a-b);return Math.round(s[Math.min(s.length-1,Math.floor(p*(s.length-1)+0.5))]);};

export function scoreRun(r){
 const dur=SCENES[r.scene].durationMs;
 const intended=r.sources.filter(s=>s.kind==='intended'&&Number.isFinite(s.at)&&s.at+s.lengthMs<=dur);
 const byIntended=new Map();
 for(const t of r.turns)for(const id of t.intendedIds)if(!byIntended.has(id))byIntended.set(id,t);
 const out={intended:intended.length,clean:0,contaminated:0,truncated:0,missed:0,taught:0,
  falseTurns:0,falseAtServer:0,falsePlayed:0,falseSpeech:0,falseNoise:0,serverTurns:r.serverTurns,
  e2e:[],toTranscript:[],committedMs:r.committedMs,sentMs:r.sentMs,
  bargeIn:null,bargeInStopMs:null,followUpTaught:null};
 for(const s of intended){
  const t=byIntended.get(s.id);
  if(!t){out.missed++;continue;}
  out[t.label]++;
  // Latency is measured from the LABELED end of the learner's words, not from
  // the detector's last voiced frame: under loud music the detector hears
  // "voice" long after the learner stopped.
  const spokeUntil=s.at+s.lengthMs;
  if(t.label==='clean'&&t.onsetAt!==null)out.e2e.push(t.onsetAt-spokeUntil);
  if(t.label==='clean'&&t.atServer!==null)out.toTranscript.push(t.atServer-spokeUntil);
  if(t.decision==='teach'&&t.onsetAt!==null)out.taught++;
 }
 for(const t of r.turns)if(!t.intendedIds.length){
  out.falseTurns++;out[t.label==='false-speech'?'falseSpeech':'falseNoise']++;
  if(t.decision!==null)out.falseAtServer++;
  if(t.onsetAt!==null)out.falsePlayed++;
 }
 if(r.scene==='interruption'){
  const q2=r.sources.find(s=>s.id==='q2');const b=r.interruption.bargeIns[0];
  out.bargeIn=Boolean(b);out.bargeInStopMs=b&&q2&&Number.isFinite(q2.at)?b.t-q2.at:null;
 }
 if(r.scene==='interruption'||r.scene==='follow-up'){
  const t=byIntended.get('q2');out.followUpTaught=Boolean(t&&t.decision==='teach'&&t.onsetAt!==null);
 }
 return out;
}

export async function runComparison({seeds=40,detectors=DETECTORS,scenes=Object.keys(SCENES)}={}){
 const rows=[];
 for(const [detector,options] of Object.entries(detectors))for(const scene of scenes)for(const path of PATHS){
  const acc={intended:0,clean:0,contaminated:0,truncated:0,missed:0,taught:0,falseTurns:0,falseAtServer:0,falsePlayed:0,falseSpeech:0,falseNoise:0,serverTurns:0,
   e2e:[],toTranscript:[],committedMs:0,sentMs:0,bargeIns:0,bargeInStop:[],followUps:0,followUpRuns:0};
  for(let seed=1;seed<=seeds;seed++){
   const s=scoreRun(await simulateScene({scene,seed,path,detectorOptions:options}));
   for(const k of ['intended','clean','contaminated','truncated','missed','taught','falseTurns','falseAtServer','falsePlayed','falseSpeech','falseNoise','serverTurns','committedMs','sentMs'])acc[k]+=s[k];
   acc.e2e.push(...s.e2e);acc.toTranscript.push(...s.toTranscript);
   if(s.bargeIn)acc.bargeIns++;if(s.bargeInStopMs!==null)acc.bargeInStop.push(s.bargeInStopMs);
   if(s.followUpTaught!==null){acc.followUpRuns++;if(s.followUpTaught)acc.followUps++;}
  }
  const minutes=seeds*SCENES[scene].durationMs/60000;
  rows.push({detector,scene,path,runs:seeds,
   intended:acc.intended,clean:acc.clean,contaminated:acc.contaminated,truncated:acc.truncated,missed:acc.missed,taught:acc.taught,
   falseTurns:acc.falseTurns,falseSpeech:acc.falseSpeech,falseNoise:acc.falseNoise,falseAtServer:acc.falseAtServer,falsePlayed:acc.falsePlayed,
   falseTurnsPerMin:+(acc.falseTurns/minutes).toFixed(2),serverTurns:acc.serverTurns,
   endToTranscriptMs:{p50:pct(acc.toTranscript,0.5),p90:pct(acc.toTranscript,0.9)},
   endToPlaybackMs:{p50:pct(acc.e2e,0.5),p90:pct(acc.e2e,0.9),n:acc.e2e.length},
   transcribedSecPerMin:+(acc.committedMs/1000/minutes).toFixed(1),sentSecPerMin:+(acc.sentMs/1000/minutes).toFixed(1),
   bargeIn:scene==='interruption'?{rate:acc.bargeIns/seeds,stopMsP50:pct(acc.bargeInStop,0.5)}:undefined,
   followUp:acc.followUpRuns?{taughtRate:acc.followUps/acc.followUpRuns}:undefined});
 }
 return {source:'mock-synthetic',generatedBy:'bench-stt-compare.mjs',seeds,detectors,assumptions:{stt:STT_PATH_ASSUMPTIONS,providers:MOCK_ASSUMPTIONS,levels:LEVEL_ASSUMPTIONS},rows};
}

export function toMarkdown(report){
 const L=[];
 const f=x=>x===null||x===undefined?'—':String(x);
 for(const det of Object.keys(report.detectors)){
  L.push(`### Detector: ${det} ${JSON.stringify(report.detectors[det])}`,'');
  L.push('| Scene | Path | Intended | Clean | Contam. | Trunc. | Missed | Taught | False turns (/min) | False at server | False answers played | End of words → transcript at server p50 | → first playback p50 / p90 | Transcribed s/min | Sent s/min | Barge-in | Follow-up taught |');
  L.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for(const r of report.rows.filter(x=>x.detector===det)){
   L.push(`| ${r.scene} | ${r.path} | ${r.intended} | ${r.clean} | ${r.contaminated} | ${r.truncated} | ${r.missed} | ${r.taught} | ${r.falseTurns} (${r.falseTurnsPerMin}) | ${r.falseAtServer} | ${r.falsePlayed} | ${f(r.endToTranscriptMs.p50)} | ${f(r.endToPlaybackMs.p50)} / ${f(r.endToPlaybackMs.p90)} | ${r.transcribedSecPerMin} | ${r.sentSecPerMin} | ${r.bargeIn?Math.round(r.bargeIn.rate*100)+'%'+(r.bargeIn.stopMsP50!==null?' ('+r.bargeIn.stopMsP50+' ms)':''):'—'} | ${r.followUp?Math.round(r.followUp.taughtRate*100)+'%':'—'} |`);
  }
  L.push('');
 }
 return L.join('\n');
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
 const arg=(n,d)=>{const i=process.argv.indexOf(n);return i>0?process.argv[i+1]:d;};
 const report=await runComparison({seeds:Number(arg('--seeds',40))});
 const md=toMarkdown(report);
 if(arg('--json'))fs.writeFileSync(arg('--json'),JSON.stringify(report,null,1));
 if(arg('--md'))fs.writeFileSync(arg('--md'),md+'\n');
 console.log(md);
}
