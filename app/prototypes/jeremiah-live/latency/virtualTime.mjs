// Deterministic virtual time for MOCK latency runs (assignment #81 7383626537).
// Mock providers "take" time by sleeping on this clock, so hundreds of turns
// run in milliseconds and every run with the same seed gives the same numbers.
// The authorizer's timeouts use the same clock (setTimer/clearTimer), so a
// mock provider that is slower than a timeout really times out.
export function createVirtualTime(){
 let now=0,seq=0;const q=[];
 const setTimer=(fn,ms)=>{const x={at:now+Math.max(0,Number(ms)||0),fn,seq:seq++,cleared:false};q.push(x);return x;};
 const clearTimer=x=>{if(x)x.cleared=true;};
 const sleep=ms=>new Promise(r=>setTimer(r,ms));
 const drain=()=>new Promise(r=>setImmediate(r));
 // Runs until `promise` settles, advancing time only when nothing else can run.
 async function run(promise){
  let done=false,val,err;
  Promise.resolve(promise).then(v=>{done=true;val=v;},e=>{done=true;err=e;});
  for(;;){
   await drain();
   if(done)break;
   q.sort((a,b)=>a.at-b.at||a.seq-b.seq);
   const next=q.shift();
   if(!next)throw new Error('virtual time: nothing scheduled and the turn did not finish');
   if(next.cleared)continue;
   now=Math.max(now,next.at);next.fn();
  }
  // Work abandoned by the turn (a discarded speculative call) never resumes.
  q.length=0;
  if(err)throw err;return val;
 }
 return Object.freeze({now:()=>now,setTimer,clearTimer,sleep,run,advance:ms=>{now+=ms;}});
}
