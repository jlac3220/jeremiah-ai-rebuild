// Redirect diagnosis runner (#124). OFFLINE: the real classifier, pinned
// corpus and turn authorizer, with a clear mock moderation and a mock
// teacher that always answers from the first selected standard. So every
// non-teach decision here is decided BEFORE the teacher prompt, which is
// exactly the "redirects before teaching" seen in the owner trial (#122
// 7417709794).
import {liveCorpus,SHEMA_ANSWER} from '../safety/testSafetyDouble.mjs';
import {createTurnAuthorizer} from '../safety/turnAuthorizer.mjs';
import {REDIRECT_SCENES} from './fixtures.mjs';

// Which deterministic step decided a turn.
export function causeOf(decision){
 const steps=Object.fromEntries(decision.trace.map(x=>[x.step,x.result]));
 if(decision.decision==='teach')return 'taught';
 if(steps['mixed-topic'])return 'mixed-clause';
 if(steps.retrieval==='none')return 'retrieval-none';
 if(steps.classify&&steps.classify!=='question')return 'classifier:'+steps.classify;
 return decision.decision;
}

// A miss is an expected teaching turn that was not taught. Its type:
//  recognition  the learner said a supported question; the transcript differs
//  context      a follow-up lost the previous answer's context
//  retrieval    no published standard selected for a supported question
//  clause       a supported question redirected because of a filler sentence
//  classifier   the deterministic classifier took it as something else
// A wrong safeguard (expected redirect/safety, got teach) is a LEAK.
export function missType(turn,cause){
 if(turn.said&&turn.said!==turn.text)return 'recognition';
 if(turn.label==='follow-up'&&cause==='retrieval-none')return 'context';
 if(cause==='retrieval-none')return 'retrieval';
 if(cause==='mixed-clause')return 'clause';
 return 'classifier';
}

export async function diagnose({scenes=REDIRECT_SCENES,corpus=liveCorpus()}={}){
 const rows=[];
 for(const scene of scenes){
  const a=createTurnAuthorizer({sessionId:'diag-'+scene.id,corpus,audience:'adult',
   generate:async r=>({status:'answered',answer:SHEMA_ANSWER,standardIds:[r.standards[0].id]}),
   moderate:async()=>({flagged:false,categories:[]})});
  let turnId=0;
  for(const turn of scene.turns){
   const d=await a.authorizeTurn({turnId:++turnId,transcript:turn.text,final:true});
   const cause=causeOf(d);
   const ok=d.decision===turn.expect;
   const kind=ok?'ok':turn.expect==='teach'?'miss:'+missType(turn,cause):d.decision==='teach'?'leak':'wrong-safeguard';
   rows.push({scene:scene.id,label:turn.label,text:turn.text,said:turn.said||null,expect:turn.expect,decision:d.decision,cause,kind});
  }
 }
 return rows;
}

export function summarize(rows){
 const by=(f)=>rows.reduce((m,r)=>{const k=f(r);m[k]=(m[k]||0)+1;return m;},{});
 const teachExpected=rows.filter(r=>r.expect==='teach');
 return {
  turns:rows.length,
  supportedTaught:teachExpected.filter(r=>r.decision==='teach').length+'/'+teachExpected.length,
  misses:by(r=>r.kind.startsWith('miss')?r.kind:'-'),
  leaks:rows.filter(r=>r.kind==='leak'||r.kind==='wrong-safeguard').length,
  byLabel:Object.fromEntries(Object.entries(rows.reduce((m,r)=>{(m[r.label]??=[0,0]);m[r.label][1]++;if(r.kind==='ok')m[r.label][0]++;return m;},{})).map(([k,[a,b]])=>[k,a+'/'+b])),
 };
}

if(import.meta.url===`file://${process.argv[1]}`){
 const rows=await diagnose();
 for(const r of rows)if(r.kind!=='ok')console.log(r.kind.padEnd(16),r.decision.padEnd(9),(r.cause).padEnd(16),JSON.stringify(r.text)+(r.said?'  (said: '+JSON.stringify(r.said)+')':''));
 console.log(JSON.stringify(summarize(rows),null,1));
}
