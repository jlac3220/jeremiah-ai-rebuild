// Real monotonic time for real-provider runs: performance.now() only.
export const createRealTime=()=>Object.freeze({
 now:()=>performance.now(),
 sleep:ms=>new Promise(r=>setTimeout(r,Math.max(0,ms))),
 setTimer:(fn,ms)=>setTimeout(fn,ms),clearTimer:id=>clearTimeout(id),
 run:p=>p,
});
