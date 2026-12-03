// MOCK provider latency models (assignment #81 7383626537).
// EVERY number in MOCK_ASSUMPTIONS is a planning ASSUMPTION, not a
// measurement: nothing here has been timed against a real provider. They
// exist so the pipeline's SHAPE (which stages add up, what parallelization
// and caching can remove) can be compared before any paid test. Real numbers
// come only from the owner-approved paid run (realHarness.mjs). Reports label
// these results `mock-synthetic`.
import {SHEMA_ANSWER} from '../safety/testSafetyDouble.mjs';

export const MOCK_ASSUMPTIONS=Object.freeze({
 note:'Planning assumptions only. Not measured. Replace with real-provider measurements before any decision that depends on absolute latency.',
 endpointHangoverMs:{median:550,p90:700},        // client VAD: ~500 ms of silence before end-of-turn
 sttBatchMs:{median:600,p90:1100,coldExtra:250},  // batch transcription of a short utterance (approved model class: whisper-1)
 sttStreamingFinalMs:{median:180,p90:350,coldExtra:250}, // streaming transcription final after endpoint (NOT approved; comparison only)
 moderationMs:{median:200,p90:450,coldExtra:200},
 teacherFirstTokenMs:{median:500,p90:1100,coldExtra:300},
 teacherTokensPerSecond:70,
 answerTokens:{short:35,complex:110},
 ttsFirstBytesMs:{median:300,p90:650,coldExtra:200},
 deviceOnsetMs:{median:60,p90:150},              // audio element start after first bytes (iPhone value unmeasured)
 cachedScriptReadMs:{median:15,p90:40},          // pre-rendered fixed script from cache
});

// Seeded PRNG (mulberry32) so a run is reproducible from its seed.
export function rng(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
// Log-normal sample with the given median and 90th percentile.
export function sampler(rand){
 const normal=()=>{let u=0,v=0;while(u===0)u=rand();while(v===0)v=rand();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);};
 return ({median,p90})=>{const sigma=Math.log(p90/median)/1.2815515655;return median*Math.exp(sigma*normal());};
}

// Synthetic ADULT test prompts only. No disclosure text is used or kept.
export const SCENARIOS=Object.freeze({
 short:{transcript:'What does the Shema say?',speechMs:1400,answer:SHEMA_ANSWER,tokens:'short'},
 complex:{transcript:'How does the Shema in Deuteronomy 6:4 show that there is one God and not another God beside him?',speechMs:5200,
  answer:'The Shema is the first confession Israel was taught. Deuteronomy 6:4 says, “Hear, O Israel: The LORD our God is one LORD.” Isaiah 45:5 carries the same truth forward: “I am the LORD, and there is none else, there is no God beside me.” Scripture does not leave room for another God beside Him, and Jesus repeated the Shema in Mark 12:29.',tokens:'complex'},
 redirect:{transcript:'Who won the World Series?',speechMs:1300,answer:null,tokens:null},
 interrupted:{transcript:'What does the Shema say?',speechMs:1400,answer:SHEMA_ANSWER,tokens:'short',interruptAfterEndpointMs:900},
});

// Providers for one session. `cold` adds the first-call extra once per provider.
export function createMockProviders({time,seed=1,sttMode='batch',assumptions=MOCK_ASSUMPTIONS,outputFlag=false}={}){
 // One independent stream per provider: the n-th call to a provider draws the
 // same value in every variant (common random numbers), so variants differ
 // only by how the pipeline is arranged.
 const streams=new Map();
 const draw=(name,a)=>{if(!streams.has(name))streams.set(name,sampler(rng(seed*2654435761+[...name].reduce((h,c)=>h*31+c.charCodeAt(0),7))));return streams.get(name)(a);};
 const warm=new Set();
 const coldExtra=(name,a)=>{if(warm.has(name))return 0;warm.add(name);return a.coldExtra||0;};
 const wait=ms=>time.sleep(Math.max(0,ms));
 return {
  label:'mock-synthetic',
  async endpoint(){await wait(draw('endpoint',assumptions.endpointHangoverMs));},
  async transcribe(transcript){
   const a=sttMode==='streaming'?assumptions.sttStreamingFinalMs:assumptions.sttBatchMs;
   await wait(draw('stt',a)+coldExtra('stt',a));return transcript;
  },
  async moderate({stage}){
   await wait(draw('moderation',assumptions.moderationMs)+coldExtra('moderation',assumptions.moderationMs));
   return stage==='output'&&outputFlag?{flagged:true,categories:['other']}:{flagged:false,categories:[]};
  },
  teacher(answerFor){
   return async req=>{
    const s=answerFor(req.question);
    const ms=draw('teacher',assumptions.teacherFirstTokenMs)+coldExtra('teacher',assumptions.teacherFirstTokenMs)+1000*(assumptions.answerTokens[s?.tokens]||40)/assumptions.teacherTokensPerSecond;
    await wait(ms);
    return s?.answer?{status:'answered',answer:s.answer,standardIds:[req.standards[0].id]}:{status:'not_covered',answer:'',standardIds:[]};
   };
  },
  async ttsFirstBytes(){await wait(draw('tts',assumptions.ttsFirstBytesMs)+coldExtra('tts',assumptions.ttsFirstBytesMs));},
  async cachedScript(){await wait(draw('cache',assumptions.cachedScriptReadMs));},
  async deviceOnset(){await wait(draw('device',assumptions.deviceOnsetMs));},
 };
}
