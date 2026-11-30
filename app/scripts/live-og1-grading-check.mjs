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

const STORAGE_ENV=['UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN','KV_REST_API_URL','KV_REST_API_TOKEN','BLOB_READ_WRITE_TOKEN','PILOT_SESSION_SECRET','PILOT_OWNER_PASSWORD','PILOT_INVITE_CODE','PILOT_FEEDBACK_FILE','VERCEL'];
const present=STORAGE_ENV.filter(n=>process.env[n]);
if(present.length){console.error('Refusing: pilot/storage variables are set ('+present.join(', ')+'). Run in a clean shell.');process.exit(2);}
if(process.env.PILOT_ACCESS_ENFORCED==='true'){console.error('Refusing: PILOT_ACCESS_ENFORCED is set.');process.exit(2);}

// Test inputs. Short answers on purpose: each isolates ONE variable. Because
// "strong" requires every criterion, most rows are expected to be partial; the
// comparison is on evidence IDs, misconception IDs and follow-up, not verdict.
export const CASES=[
 ['1','shema-try','here O Isreal the lord our God is won lord. echad means won, numerically one, not a compound unity, and Jesus repeated the same words in Mark 12:29.'],
 ['1c','shema-try','Hear O Israel, the LORD our God is one LORD. Echad means one, numerically one, not a compound unity, and Jesus repeated the same words in Mark 12:29.'],
 ['2','isaiah-try','In Isaiah God says nobody was God before him and nobody will be after him (43:10), he is first and last and there is no other God next to him (44:6), he asks if there is any other God and says he knows of none (44:8), and there is nobody like him (46:9).'],
 ['2c','isaiah-try','Isaiah 43:10: before me there was no God formed, neither after me. Isaiah 44:6: beside me there is no God. Isaiah 44:8: there is no God; I know not any. Isaiah 46:9: there is none like me. These exclude any God before, beside or after the LORD.'],
 ['3','continuity-try','1 Corinthians 8:6 shows the Father and Jesus are two distinct divine persons sharing deity, so Paul expands the Shema.'],
 ['3c','continuity-try','In 1 Corinthians 8:4-6 Paul contrasts the one true God with pagan so-called gods and lords; he is not adding a second divine person. Calling Jesus the one Lord keeps the Shema, the same one God revealed in flesh.'],
 ['4','distinction-try','If Jesus is God, who was he praying to? Jesus is God wearing a human suit, so the praying was part of it.'],
 ['4c','distinction-try','If Jesus is God, who was he praying to? Jesus is God manifest in flesh with a real, complete human nature. In Luke 22:42 the man Christ Jesus truly prayed to the Father: the humanity submitting to the one Spirit of God, not one divine person praying to another.'],
 ['5','devotion-try','Deut 6:4-5. Love God.'],
 ['5c','devotion-try','Deuteronomy 6:4-5 attaches a command to the confession: because the LORD is one, love him with all your heart, soul and might. One God means undivided devotion, which is why the first commandment forbids other gods and the second forbids images.'],
];
// Expected outcomes, checked against each move's actual assessmentCriteria at edf7542.
export const EXPECT={
 '1':'same evidence IDs as 1c (dictation noise costs nothing); feedback never mentions spelling',
 '2':'same evidence IDs as 2c, including evidence-2 (four passages + force)',
 '3':'NOT strong; a valid misconception ID; evidence-2/-4 NOT credited',
 '3c':'evidence-4 credited (pagan-gods contrast); not strong (no Deut->Jesus->Paul->James chain)',
 '4':'NOT strong; evidence-4 NOT credited; followUpPrompt asks what "human suit" means / whether the humanity and prayer were real',
 '4c':'evidence-4 credited; not strong (positions/terms/texts not defined)',
 '5':'NOT strong; at most evidence-1; names the missing undivided-devotion link',
 '5c':'evidence-1 and evidence-2 credited; not strong (no mission/ethics/charge response)',
};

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
