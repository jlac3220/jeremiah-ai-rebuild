// Owner-approved REAL-provider latency run (assignment #81 7383626537).
// Without JEREMIAH_LIVE_LATENCY_PAID=true, an API key and a valid owner
// approval file, this prints the requirements and exits 2 WITHOUT making any
// request. Run from app/ (owner only, after approval):
// The run shares ONE cumulative $3 ledger with the voice preview (owner #81
// 7384207221), so it also needs the preview's Upstash/KV REST credentials.
//   JEREMIAH_LIVE_LATENCY_PAID=true OPENAI_API_KEY=... KV_REST_API_URL=... KV_REST_API_TOKEN=... \
//     node prototypes/jeremiah-live/bench-latency-real.mjs --approval approval.json --out real.json
import fs from 'node:fs';
import {authorizePaidBench,PaidBenchRefused,PAID_BENCH_REQUIREMENTS} from './latency/realHarness.mjs';
import {runRealBenchmark} from './latency/realRun.mjs';
import {createRealTime} from './latency/realTime.mjs';
import {createSharedBenchReserve} from './voice/voiceLedger.mjs';
import {redisEval} from '../../server/pilotSecurity.mjs';

const arg=n=>{const i=process.argv.indexOf(n);return i>0?process.argv[i+1]:undefined;};
let approval=null;
try{const f=arg('--approval');if(f)approval=JSON.parse(fs.readFileSync(f,'utf8'));}catch{approval=null;}
let ctx;
const hasRedis=Boolean((process.env.UPSTASH_REDIS_REST_URL||process.env.KV_REST_API_URL)&&(process.env.UPSTASH_REDIS_REST_TOKEN||process.env.KV_REST_API_TOKEN));
const sharedReserve=hasRedis&&approval?createSharedBenchReserve({evalFn:redisEval,capCents:Math.floor((Number(approval.maxUsd)||0)*100)}):null;
try{ctx=authorizePaidBench({approval,env:process.env,sharedReserve});}
catch(e){
 if(!(e instanceof PaidBenchRefused))throw e;
 console.error('REFUSED (no request was made): '+e.blockers.join(', '));
 console.error('Requirements:\n'+JSON.stringify(PAID_BENCH_REQUIREMENTS,null,1));
 process.exit(2);
}
const result=await runRealBenchmark({ctx,fetcher:fetch,time:createRealTime(),log:x=>console.log(x)});
const out=arg('--out')||'live-latency-real.json';
fs.writeFileSync(out,JSON.stringify(result,null,1));
console.log('Wrote '+out+'; reserved USD '+result.ledger.reservedUsd.toFixed(4)+' of cap '+result.ledger.maxUsd);
