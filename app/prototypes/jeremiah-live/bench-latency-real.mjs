// Owner-approved REAL-provider latency run (assignment #81 7383626537;
// corrected in #81 7386177674). There is NO approval file option: the run is
// authorized only by the COMMITTED record voice/paidApproval.mjs
// (VOICE_PAID_APPROVAL, benchmark.approved), changed by a reviewed commit
// naming the owner's approving comment. Without JEREMIAH_LIVE_LATENCY_PAID=true,
// an API key, the shared Redis ledger and that approval, this prints the
// requirements and exits 2 WITHOUT making any request. Run from app/:
//   JEREMIAH_LIVE_LATENCY_PAID=true OPENAI_API_KEY=... KV_REST_API_URL=... KV_REST_API_TOKEN=... \
//     node prototypes/jeremiah-live/bench-latency-real.mjs --out real.json
import fs from 'node:fs';
import {authorizePaidBench,PaidBenchRefused,PAID_BENCH_REQUIREMENTS} from './latency/realHarness.mjs';
import {runRealBenchmark} from './latency/realRun.mjs';
import {createRealTime} from './latency/realTime.mjs';
import {VOICE_PAID_APPROVAL} from './voice/paidApproval.mjs';
import {redisEval} from '../../server/pilotSecurity.mjs';

const arg=n=>{const i=process.argv.indexOf(n);return i>0?process.argv[i+1]:undefined;};
if(process.argv.includes('--approval')){console.error('REFUSED (no request was made): --approval is not accepted; the committed VOICE_PAID_APPROVAL is the only approval.');process.exit(2);}
const hasRedis=Boolean((process.env.UPSTASH_REDIS_REST_URL||process.env.KV_REST_API_URL)&&(process.env.UPSTASH_REDIS_REST_TOKEN||process.env.KV_REST_API_TOKEN));
let ctx;
try{ctx=authorizePaidBench({approval:VOICE_PAID_APPROVAL,env:process.env,evalFn:hasRedis?redisEval:null});}
catch(e){
 if(!(e instanceof PaidBenchRefused))throw e;
 console.error('REFUSED (no request was made): '+e.blockers.join(', '));
 console.error('Requirements:\n'+JSON.stringify(PAID_BENCH_REQUIREMENTS,null,1));
 process.exit(2);
}
const result=await runRealBenchmark({ctx,fetcher:fetch,time:createRealTime(),log:x=>console.log(x)});
const out=arg('--out')||'live-latency-real.json';
fs.writeFileSync(out,JSON.stringify(result,null,1));
console.log('Wrote '+out+'; reserved USD '+result.ledger.reservedUsd.toFixed(4)+' of shared cap '+result.ledger.maxUsd);
