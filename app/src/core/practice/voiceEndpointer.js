// Persistent-microphone end-pointing for Practice (no DOM, no network).
// The values are the ones that passed on the owner's iPhone in the mic spike
// (88ff462, Nov 30 2026: 6/6 turns live, every answer ended on 'hang').
// scripts/test-practice-transcribe.mjs pins them to public/mic-spike/spikeCore.js,
// so a refactor cannot quietly change the behavior that was tested on a device.
export const FRAME_MS=50;
export const CAPTURE_DEFAULTS=Object.freeze({
 speechDb:-50,     // absolute floor for a "speech" frame (dBFS)
 floorMarginDb:12, // or this far above the measured noise floor, whichever is higher
 calibrateMs:300,  // noise floor measured over the first frames of each turn
 waitMs:8000,      // silent thinking allowed before any speech
 hangMs:2000,      // silence after speech that ends the answer (shorter pauses never cut)
 minSpeechMs:300,  // speech needed before a hang can end the answer
 maxMs:30000,      // hard cap per answer (the server enforces the same cap)
});

export function rmsOf(samples){
 if(!samples||!samples.length)return 0;
 let s=0;for(let i=0;i<samples.length;i++)s+=samples[i]*samples[i];
 return Math.sqrt(s/samples.length);
}
export function toDb(rms){return rms>0?Math.max(-120,20*Math.log10(rms)):-120;}

// Fed one level per FRAME_MS. Never ends while speech continues: it stops only
// on a full hangMs of silence AFTER enough speech, no speech within waitMs,
// the hard cap, or finish() (the learner's "Done" tap / cancel).
export function createEndpointer(opts={}){
 const o={...CAPTURE_DEFAULTS,...opts};
 let t=0,floorSum=0,floorN=0,floor=null,speechMs=0,firstSpeechMs=null,lastSpeechMs=null,peakDb=-120,result=null;
 const threshold=()=>Math.max(o.speechDb,Math.min(floor??-120,-50)+o.floorMarginDb);
 return {
  push(db){
   if(result)return result;
   t+=FRAME_MS;if(db>peakDb)peakDb=db;
   if(t<=o.calibrateMs){floorSum+=db;floorN++;floor=floorSum/floorN;}
   if(db>=threshold()){speechMs+=FRAME_MS;lastSpeechMs=t;if(firstSpeechMs===null)firstSpeechMs=t;}
   if(t>=o.maxMs)result='cap';
   else if(firstSpeechMs===null&&t>=o.waitMs)result='no-speech';
   else if(speechMs>=o.minSpeechMs&&lastSpeechMs!==null&&t-lastSpeechMs>=o.hangMs)result='hang';
   return result;
  },
  finish(reason='done-tap'){if(!result)result=reason;return result;},
  get result(){return result;},
  stats(){return {durMs:t,speechMs,firstSpeechMs,peakDb:Math.round(peakDb),end:result};},
 };
}
