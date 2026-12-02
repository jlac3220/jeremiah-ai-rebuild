// OPT-IN, PAID live check of OG.1 discussion grading. Owner approval required
// for every run. DRY RUN BY DEFAULT: without OG1_LIVE_CHECK_CONFIRM it prints
// the plan (rows, call count, command) and exits 0 without reading any key or
// touching the network.
//
// Storage-free: calls teachWithJeremiah() directly, outside withPilotService,
// so no Redis/KV, Blob, pilot session, progress or feedback is touched and no
// participant analytics are written. The ONLY network call is to
// api.openai.com, through the guarded fetcher below.
//
// Required env for a paid run (set in the shell, never committed; this script
// reads no .env):
//   OPENAI_API_KEY               dedicated test key (separate OpenAI project with
//                                its own hard spend limit). Never the pilot key.
//   JEREMIAH_OPENAI_MODEL_DEEP   the exact model the pilot uses for free_response
//   OG1_LIVE_CHECK_CONFIRM       must equal the number of calls in the set
// Optional:
//   OG1_LIVE_CHECK_SET           "final" (default, every row in CASES)
//
// Hard limits: at most CAP outbound requests per process, at most ONE request
// per row (the service's one transient retry is blocked here), no retries.
import OG1 from '../src/core/classroom/content/OG_1_LESSON.js';
import {teachWithJeremiah} from '../server/teacherCore.mjs';
// Inputs and expectations live in a side-effect-free module so offline tests
// can check them without loading this paid script.
import {CASES,EXPECT,checkRow,checkPairs} from './fixtures/og1-grading-cases.mjs';
export {CASES,EXPECT};

export const SETS={final:CASES};
export const CAP=24;
const setName=process.env.OG1_LIVE_CHECK_SET||'final';
const chosen=SETS[setName];
if(!chosen){console.error('OG1_LIVE_CHECK_SET must be one of: '+Object.keys(SETS).join(', '));process.exit(2);}
if(chosen.length>CAP){console.error(`Refusing: ${chosen.length} rows exceed the cap of ${CAP}.`);process.exit(2);}
const command=`OG1_LIVE_CHECK_CONFIRM=${chosen.length} OPENAI_API_KEY=<dedicated test key> JEREMIAH_OPENAI_MODEL_DEEP=<pilot deep model> node scripts/live-og1-grading-check.mjs  (from app/)`;

if(process.env.OG1_LIVE_CHECK_CONFIRM===undefined){
 console.log(JSON.stringify({mode:'dry-run (no key read, no network, no cost)',set:setName,paidCallsIfConfirmed:chosen.length,
  rows:chosen.map(([id,moveId])=>({id,moveId,expected:EXPECT[id]})),toRun:command},null,1));
 process.exit(0);
}
if(process.env.OG1_LIVE_CHECK_CONFIRM!==String(chosen.length)){console.error(`Refusing: set OG1_LIVE_CHECK_CONFIRM=${chosen.length} to approve exactly ${chosen.length} paid calls.`);process.exit(2);}

const STORAGE_ENV=['UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN','KV_REST_API_URL','KV_REST_API_TOKEN','BLOB_READ_WRITE_TOKEN','PILOT_SESSION_SECRET','PILOT_OWNER_PASSWORD','PILOT_INVITE_CODE','PILOT_FEEDBACK_FILE','VERCEL'];
const present=STORAGE_ENV.filter(n=>process.env[n]);
if(present.length){console.error('Refusing: pilot/storage variables are set ('+present.join(', ')+'). Run in a clean shell.');process.exit(2);}
if(process.env.PILOT_ACCESS_ENFORCED==='true'){console.error('Refusing: PILOT_ACCESS_ENFORCED is set.');process.exit(2);}
if(!process.env.OPENAI_API_KEY||!process.env.JEREMIAH_OPENAI_MODEL_DEEP){console.error('Refusing: OPENAI_API_KEY and JEREMIAH_OPENAI_MODEL_DEEP are required.');process.exit(2);}

let sent=0;
// Also records the model's raw IDs before sanitizeDecision, so the report
// shows what the sanitizer dropped. No extra request.
const guardedFetcher=(perCase)=>async(url,options)=>{
 if(new URL(url).origin!=='https://api.openai.com')throw new Error('blocked host');
 if(perCase.used)throw new Error('retry blocked'); // surfaces as network_or_timeout → unscored, no second charge
 if(sent>=CAP)throw new Error('cap reached');
 perCase.used=true;sent++;
 const response=await (globalThis.__og1TestFetch||fetch)(url,options);
 try{
  const json=await response.clone().json();
  const text=json?.output?.flatMap(i=>i?.content||[]).find(p=>p?.type==='output_text')?.text;
  const raw=JSON.parse(text||'{}');
  perCase.raw={evidence:raw.evidenceObserved,misconceptions:raw.misconceptionIds};
 }catch{perCase.raw=null;}
 return response;
};

const out=[];
let stoppedEarly=null;
for(const [id,moveId,learnerResponse] of chosen){
 const move=OG1.instructionalMoves.find(m=>m.id===moveId);
 if(!move)throw new Error('unknown move '+moveId);
 const perCase={used:false,raw:null};
 const d=await teachWithJeremiah({standardId:'OG.1.LESSON.18',moveId,learnerResponse:{text:learnerResponse},learnerState:{completedMoveIds:[],evidenceIds:[],misconceptions:[],attemptsByMove:{}}},{fetcher:guardedFetcher(perCase)});
 const row={id,moveId,learnerResponse,source:d.source,verdict:d.verdict,evidence:d.evidenceObserved,misconceptions:d.misconceptionIds,
  rawEvidence:perCase.raw?.evidence,rawMisconceptions:perCase.raw?.misconceptions,followUp:d.followUpPrompt,feedback:d.teacherMessage,expected:EXPECT[id]};
 row.droppedBySanitizer=[...(Array.isArray(row.rawEvidence)?row.rawEvidence:[]),...(Array.isArray(row.rawMisconceptions)?row.rawMisconceptions:[])].map(String).filter(x=>!row.evidence.includes(x)&&!row.misconceptions.includes(x));
 row.failures=d.source==='openai'?checkRow(id,row):['not graded by the model (source '+d.source+')'];
 out.push(row);
 // Stop on the first row the model did not grade (HTTP error, timeout, bad
 // reply): later rows would likely fail the same way, and nothing is retried.
 if(d.source!=='openai'){stoppedEarly={afterRow:id,source:d.source};break;}
}
const byId=Object.fromEntries(out.map(r=>[r.id,r]));
const pairs=checkPairs(byId);
const failedRows=out.filter(r=>r.failures.length).map(r=>r.id);
const failedPairs=pairs.filter(p=>p.failures.length).map(p=>p.pair.join('/'));
console.log(JSON.stringify({commit:'see git rev-parse HEAD',model:process.env.JEREMIAH_OPENAI_MODEL_DEEP,paidRequests:sent,stoppedEarly,
 summary:{rows:out.length,rowsPassing:out.length-failedRows.length,failedRows,pairs:pairs.length,failedPairs},pairs,results:out},null,1));
if(stoppedEarly){console.error(`Stopped after row ${stoppedEarly.afterRow}: not graded by the model (source ${stoppedEarly.source}). ${chosen.length-out.length} rows not sent. Report it; do not rerun automatically.`);process.exitCode=1;}
