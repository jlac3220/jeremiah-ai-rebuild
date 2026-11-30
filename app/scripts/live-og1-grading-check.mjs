// OPT-IN, PAID live check of OG.1 discussion grading. Owner approval required
// for every run. Storage-free: calls teachWithJeremiah() directly, outside
// withPilotService, so no Redis/KV, Blob, pilot session, progress or feedback
// is touched and no participant analytics are written. The ONLY network call is
// to api.openai.com, through the guarded fetcher below.
//
// Required env (set in the shell, never committed; this script reads no .env):
//   OPENAI_API_KEY               dedicated test key (separate OpenAI project with
//                                its own hard spend limit). Never the pilot key.
//   JEREMIAH_OPENAI_MODEL_DEEP   the exact model the pilot uses for free_response
//   OG1_LIVE_CHECK_CONFIRM       must equal the number of calls requested (5 or 10)
// Optional:
//   OG1_LIVE_CHECK_SET           "core" (5 calls) or "paired" (10 calls, default)
//
// Hard limits: at most 10 outbound requests per process, at most ONE request
// per case (the service's one transient retry is blocked here), no retries.
import OG1 from '../src/core/classroom/content/OG_1_LESSON.js';
import {teachWithJeremiah} from '../server/teacherCore.mjs';
// Inputs and expectations live in a side-effect-free module so offline tests
// can check them without loading this paid script.
import {CASES,EXPECT} from './fixtures/og1-grading-cases.mjs';
export {CASES,EXPECT};

const STORAGE_ENV=['UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN','KV_REST_API_URL','KV_REST_API_TOKEN','BLOB_READ_WRITE_TOKEN','PILOT_SESSION_SECRET','PILOT_OWNER_PASSWORD','PILOT_INVITE_CODE','PILOT_FEEDBACK_FILE','VERCEL'];
const present=STORAGE_ENV.filter(n=>process.env[n]);
if(present.length){console.error('Refusing: pilot/storage variables are set ('+present.join(', ')+'). Run in a clean shell.');process.exit(2);}
if(process.env.PILOT_ACCESS_ENFORCED==='true'){console.error('Refusing: PILOT_ACCESS_ENFORCED is set.');process.exit(2);}

const set=(process.env.OG1_LIVE_CHECK_SET||'paired');
const chosen=set==='core'?CASES.filter(c=>!c[0].endsWith('c')):set==='paired'?CASES:null;
if(!chosen){console.error('OG1_LIVE_CHECK_SET must be core or paired.');process.exit(2);}
const CAP=10;
if(chosen.length>CAP||process.env.OG1_LIVE_CHECK_CONFIRM!==String(chosen.length)){console.error(`Refusing: set OG1_LIVE_CHECK_CONFIRM=${chosen.length} to approve exactly ${chosen.length} paid calls.`);process.exit(2);}
if(!process.env.OPENAI_API_KEY||!process.env.JEREMIAH_OPENAI_MODEL_DEEP){console.error('Refusing: OPENAI_API_KEY and JEREMIAH_OPENAI_MODEL_DEEP are required.');process.exit(2);}

let sent=0;
const guardedFetcher=(perCase)=>async(url,options)=>{
 if(new URL(url).origin!=='https://api.openai.com')throw new Error('blocked host');
 if(perCase.used)throw new Error('retry blocked'); // surfaces as network_or_timeout → unscored, no second charge
 if(sent>=CAP)throw new Error('cap reached');
 perCase.used=true;sent++;
 return (globalThis.__og1TestFetch||fetch)(url,options);
};

const out=[];
for(const [id,moveId,learnerResponse] of chosen){
 const move=OG1.instructionalMoves.find(m=>m.id===moveId);
 if(!move)throw new Error('unknown move '+moveId);
 const d=await teachWithJeremiah({standardId:'OG.1.LESSON.18',moveId,learnerResponse,learnerState:{completedMoveIds:[],evidenceIds:[],misconceptions:[],attemptsByMove:{}}},{fetcher:guardedFetcher({used:false})});
 out.push({id,moveId,learnerResponse,source:d.source,verdict:d.verdict,evidence:d.evidenceObserved,misconceptions:d.misconceptionIds,followUp:d.followUpPrompt,feedback:d.teacherMessage,expected:EXPECT[id]||('control for row '+id.slice(0,-1))});
}
console.log(JSON.stringify({commit:'see git rev-parse HEAD',model:process.env.JEREMIAH_OPENAI_MODEL_DEEP,paidRequests:sent,results:out},null,1));
if(out.some(r=>r.source!=='openai'))console.error('Some rows were NOT graded by the model (source != openai). Report them; do not rerun automatically.');
