// Persistent-microphone feasibility spike: pure logic (no DOM, no network).
// Question this spike answers on a real iPhone: if the page opens the mic ONCE
// and keeps it open, does the mic stream still carry real audio on turn 2+
// after an Ash clip has played? Nothing is uploaded; nothing is transcribed.

export const FRAME_MS=50;
export const DEFAULTS=Object.freeze({
 turns:3,          // clip -> record cycles
 speechDb:-50,     // absolute floor for a "speech" frame (dBFS)
 floorMarginDb:12, // or this far above the measured noise floor, whichever is higher
 calibrateMs:300,  // noise floor measured over the first frames of each turn
 waitMs:8000,      // silent thinking allowed before any speech
 hangMs:2000,      // silence after speech that ends the answer (pauses shorter than this never cut)
 minSpeechMs:300,  // speech needed before a hang can end the answer
 maxMs:30000,      // hard cap per answer
 liveSpeechMs:250, // per-turn verdict: this much speech-level audio means the mic is live
});

export function rmsOf(samples){
 if(!samples||!samples.length)return 0;
 let s=0;for(let i=0;i<samples.length;i++)s+=samples[i]*samples[i];
 return Math.sqrt(s/samples.length);
}
export function toDb(rms){return rms>0?Math.max(-120,20*Math.log10(rms)):-120;}

// ?turns=1..6  ?play=element|webaudio
export function parseSpikeFlags(search=''){
 const q=new URLSearchParams(String(search||'').replace(/^\?/,''));
 const t=Number.parseInt(q.get('turns')||'',10);
 const play=q.get('play')==='webaudio'?'webaudio':'element';
 return {turns:Number.isFinite(t)?Math.min(6,Math.max(1,t)):DEFAULTS.turns,play};
}

// End-pointer fed one level per FRAME_MS. Never ends while speech continues:
// it stops only on (a) a full hangMs of silence AFTER enough speech, (b) no
// speech at all within waitMs, (c) the hard cap, or (d) the owner's Done tap.
export function createEndpointer(opts={}){
 const o={...DEFAULTS,...opts};
 let t=0,floorSum=0,floorN=0,floor=null,speechMs=0,firstSpeechMs=null,lastSpeechMs=null,peakDb=-120,sumDb=0,frames=0,result=null;
 // Floor is capped at -50 dBFS so an owner who speaks immediately cannot raise the bar above -38.
 const threshold=()=>Math.max(o.speechDb,Math.min(floor??-120,-50)+o.floorMarginDb);
 return {
  push(db){
   if(result)return result;
   t+=FRAME_MS;frames++;sumDb+=db;if(db>peakDb)peakDb=db;
   if(t<=o.calibrateMs){floorSum+=db;floorN++;floor=floorSum/floorN;}
   if(db>=threshold()){speechMs+=FRAME_MS;lastSpeechMs=t;if(firstSpeechMs===null)firstSpeechMs=t;}
   if(t>=o.maxMs)result='cap';
   else if(firstSpeechMs===null&&t>=o.waitMs)result='no-speech';
   else if(speechMs>=o.minSpeechMs&&lastSpeechMs!==null&&t-lastSpeechMs>=o.hangMs)result='hang';
   return result;
  },
  finish(reason='done-tap'){if(!result)result=reason;return result;},
  get result(){return result;},
  stats(){
   return {durMs:t,speechMs,firstSpeechMs,peakDb:Math.round(peakDb),meanDb:frames?Math.round(sumDb/frames):-120,floorDb:floor===null?null:Math.round(floor),thresholdDb:Math.round(threshold()),end:result};
  },
 };
}

// A turn proves the mic is live when speech-level audio reached the stream.
export function turnVerdict(stats,{liveSpeechMs=DEFAULTS.liveSpeechMs}={}){
 return stats&&stats.speechMs>=liveSpeechMs?'live':'silent';
}

// Overall answer to the spike question.
export function overallVerdict(turns){
 if(!turns.length)return 'NO-RUN';
 const v=turns.map(x=>x.verdict);
 if(v[0]!=='live')return 'INCONCLUSIVE-TURN1-SILENT';
 if(v.length<2)return 'INCONCLUSIVE-ONE-TURN';
 if(v.every(x=>x==='live'))return 'PASS-MIC-STAYS-LIVE';
 if(v.slice(1).every(x=>x==='silent'))return 'FAIL-MIC-DIES-AFTER-PLAYBACK';
 return 'MIXED';
}

// Copyable report: levels, timings and events only. No audio, no words.
export function formatReport({flags,ua='',events=[],turns=[]}){
 const lines=['mic-spike v1 turns='+flags.turns+' play='+flags.play,'ua: '+String(ua).slice(0,160)];
 for(const e of events.slice(-40))lines.push(e);
 turns.forEach((x,i)=>{
  const s=x.stats;
  lines.push('#'+(i+1)+' '+x.verdict+' end='+s.end+' dur='+s.durMs+'ms speech='+s.speechMs+'ms first='+(s.firstSpeechMs??'-')+'ms peak='+s.peakDb+'dB mean='+s.meanDb+'dB floor='+(s.floorDb??'-')+'dB thr='+s.thresholdDb+'dB clipPeak='+(x.clipPeakDb??'-')+'dB rec='+(x.recBytes??'-')+'B/'+(x.recMs??'-')+'ms recPeak='+(x.recPeakDb??'-')+'dB');
 });
 lines.push('verdict: '+overallVerdict(turns));
 return lines.join('\n');
}
