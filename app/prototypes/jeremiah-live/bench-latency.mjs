// Jeremiah Live latency benchmark (assignment #81 7383626537). OFFLINE:
// no network, no key, no paid call. Run from app/:
//   node prototypes/jeremiah-live/bench-latency.mjs [--sessions 150] [--json out.json]
// Part A is a REAL measurement of the safety gate's own overhead on this
// machine (monotonic clock). Part B is a MOCK model of the controlled speech
// path: its provider latencies are planning assumptions (mockProviders.mjs),
// not measurements, and every row says so.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {GATE_CASES,coldProbe,warmRun} from './latency/gateOverhead.mjs';
import {createVirtualTime} from './latency/virtualTime.mjs';
import {createMockProviders,SCENARIOS,MOCK_ASSUMPTIONS} from './latency/mockProviders.mjs';
import {createControlledSession,VARIANTS} from './latency/controlledTurn.mjs';
import {summarize,totalMs,stageDurations,STAGES,SOURCE,TARGETS,meetsTargets} from './latency/stages.mjs';
import {liveCorpus} from './safety/testSafetyDouble.mjs';

const arg=(name,d)=>{const i=process.argv.indexOf(name);return i>0?process.argv[i+1]:d;};
const self=fileURLToPath(import.meta.url);

if(process.argv.includes('--cold-probe')){
 console.log(JSON.stringify(await coldProbe(arg('--cold-probe'))));
 process.exit(0);
}

export async function runMockMatrix({sessions=150,warmTurns=3,seed=7,variants=VARIANTS,sttModes=['batch']}={}){
 const corpus=liveCorpus();
 const rows=[];const records=[];
 for(const sttMode of sttModes)for(const [variantName,variant] of Object.entries(variants))for(const [name,sc] of Object.entries(SCENARIOS)){
  const recs=[];
  for(let s=0;s<sessions;s++){
   const time=createVirtualTime();
   const providers=createMockProviders({time,seed:seed*100003+s*7919+name.length*31,sttMode});
   const answers=new Map(Object.values(SCENARIOS).map(x=>[x.transcript,x]));
   providers.generate=providers.teacher(q=>answers.get(q));
   const session=createControlledSession({providers,time,variant,corpus,source:SOURCE.MOCK});
   for(let t=0;t<=warmTurns;t++)recs.push(await time.run(session.runTurn({...sc,name},{variantName})));
  }
  records.push(...recs);
  for(const cold of [true,false]){
   const sel=recs.filter(r=>r.cold===cold);
   const tot=summarize(sel.map(totalMs));
   const stages={};
   for(const st of STAGES.slice(1)){const v=summarize(sel.map(r=>stageDurations(r)[st]));if(v.n)stages[st]=v.p50;}
   rows.push({source:SOURCE.MOCK,sttMode,variant:variantName,scenario:name,cold,decisions:[...new Set(sel.map(r=>r.decision))].join(','),
    played:sel.filter(r=>r.played).length,n:sel.length,total:tot,meetsTargets:tot.n?meetsTargets(tot):null,stageP50:stages,
    bargeIn:sel[0]?.bargeIn?{stopLatencyMs:0,playedAfterBargeIn:sel.filter(r=>r.bargeIn?.playedAfterBargeIn).length}:undefined});
  }
 }
 return {rows,records};
}

const fmt=v=>v===null||v===undefined?'—':v<10?v.toFixed(3):String(Math.round(v));
async function main(){
 const sessions=Number(arg('--sessions',150));
 const env={node:process.version,platform:process.platform,arch:process.arch,cpu:os.cpus()[0]?.model||'unknown',cpus:os.cpus().length,date:new Date().toISOString()};
 // Part A: real offline gate overhead.
 const cold={};
 for(const kind of Object.keys(GATE_CASES)){
  const r=spawnSync(process.execPath,[self,'--cold-probe',kind],{encoding:'utf8'});
  if(r.status!==0)throw new Error('cold probe failed: '+r.stderr);
  cold[kind]=JSON.parse(r.stdout.trim().split('\n').pop());
 }
 const warm=await warmRun();
 const warmParallel=await warmRun({iterations:1000,parallelInputModeration:true});
 console.log('## A. Safety gate overhead — MEASURED offline ('+env.node+', '+env.cpu+')\n');
 console.log('| turn | decision | cold total ms (fresh process) | corpus build ms | warm p50 | warm p90 | warm p95 | warm max |');
 console.log('|---|---|---|---|---|---|---|---|');
 for(const k of Object.keys(GATE_CASES))console.log(`| ${k} | ${warm[k].decision} | ${fmt(cold[k].totalMs)} | ${fmt(cold[k].corpusBuildMs)} | ${fmt(warm[k].total.p50)} | ${fmt(warm[k].total.p90)} | ${fmt(warm[k].total.p95)} | ${fmt(warm[k].total.max)} |`);
 // Part B: mock controlled speech path.
 const {rows}=await runMockMatrix({sessions,sttModes:['batch','streaming']});
 console.log('\n## B. Controlled speech path — MOCK (synthetic provider latencies; NOT measured)\n');
 console.log('Speech end → audio onset, ms. Targets p50 ≤ '+TARGETS.p50Ms+', p95 ≤ '+TARGETS.p95Ms+' (engineering goals).\n');
 console.log('| STT | variant | scenario | cold | decision | played/n | p50 | p90 | p95 | meets |');
 console.log('|---|---|---|---|---|---|---|---|---|---|');
 for(const r of rows)console.log(`| ${r.sttMode}${r.sttMode==='streaming'?' (not approved)':''} | ${r.variant} | ${r.scenario} | ${r.cold?'cold':'warm'} | ${r.decisions} | ${r.played}/${r.n} | ${fmt(r.total.p50)} | ${fmt(r.total.p90)} | ${fmt(r.total.p95)} | ${r.meetsTargets===null?'n/a (nothing plays)':r.meetsTargets?'yes':'no'} |`);
 console.log('\n### Stage p50 (ms from previous stage), warm, batch STT — MOCK\n');
 const cols=STAGES.slice(1);
 console.log('| variant | scenario | '+cols.join(' | ')+' | total p50 |');console.log('|---|---|'+cols.map(()=>'---|').join('')+'---|');
 for(const r of rows.filter(r=>r.sttMode==='batch'&&!r.cold&&r.total.n&&['baseline','allSafe'].includes(r.variant)))console.log(`| ${r.variant} | ${r.scenario} | `+cols.map(c=>fmt(r.stageP50[c])).join(' | ')+` | ${fmt(r.total.p50)} |`);
 console.log('\nGate overhead with parallelInputModeration (measured, warm p50 ms): '+Object.entries(warmParallel).map(([k,v])=>k+' '+fmt(v.total.p50)).join(', '));
 const json=arg('--json');
 if(json)fs.writeFileSync(json,JSON.stringify({env,assumptions:MOCK_ASSUMPTIONS,gate:{cold,warm,warmParallel},mock:rows},null,1));
}
if(process.argv[1]===self)await main();
