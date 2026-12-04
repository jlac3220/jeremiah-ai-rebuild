// Labeled synthetic acoustic scenes for the streaming vs turn-based
// transcription comparison (assignment #81 7418310357). OFFLINE and
// deterministic: every level comes from a seeded PRNG.
//
// A scene is a set of LABELED sources. Each source says what it is
// (intended learner speech, music, background speech) and, for speech, the
// words it carries. The simulator mixes them into the microphone level the
// turn detector sees (RMS after the browser's echo cancellation, noise
// suppression and gain control) and uses the labels to score every turn.
//
// LEVELS ARE ASSUMPTIONS, not measurements. They were chosen around the
// detector's thresholds (handsFree.js: minLevel 0.012, speakingMinLevel
// 0.045) so that soft and loud variants sit on either side. Real levels on
// the owner's iPhone and desktop are unmeasured; the owner's noisy desktop
// trial (#84, 10:40 a.m. CT) had 4 of 9 spoken turns discarded and 8
// redirects, which these scenes reproduce qualitatively.
import {rng} from '../latency/mockProviders.mjs';

export const LEVEL_ASSUMPTIONS=Object.freeze({
 note:'Planning assumptions only. Microphone RMS after browser processing; not measured on a device.',
 roomFloor:0.004,
 learnerVoice:0.075,          // the learner, close to the device
 musicSoft:0.012,musicLoud:0.04,
 backgroundFar:0.018,         // TV or conversation across the room
 backgroundNear:0.05,         // someone talking near the device
 echoResidual:0.022,          // Jeremiah's own voice after echo cancellation
 msPerWord:330,
 jeremiahCharsPerSecond:14,   // playback length of an approved answer
});

export const TEXT=Object.freeze({
 question:'What does the Shema say?',
 followUp:'Tell me more.',
 interruption:'What do you mean?',
 background:Object.freeze([
  'Did you see the game last night?',
  'I will pick up groceries after work.',
  'Turn left at the next light.',
  'The weather is supposed to be nice tomorrow.',
  'Can you pass me the remote?',
  'We should leave by six.',
 ]),
});

const words=t=>t.split(/\s+/).filter(Boolean).length;
export const speechMsFor=t=>Math.max(700,words(t)*LEVEL_ASSUMPTIONS.msPerWord);

// Intended learner utterance. `at` is absolute ms, or an anchor resolved by
// the simulator: {after:'onset'|'replyEnd', ofIntended:<source id>, delayMs}.
const ask=(id,text,at,level=LEVEL_ASSUMPTIONS.learnerVoice)=>({id,kind:'intended',text,at:Number.isFinite(at)?at:null,anchor:Number.isFinite(at)?null:at,lengthMs:speechMsFor(text),level});
const music=(level,from,to)=>({id:'music',kind:'music',at:from,lengthMs:to-from,level});
// Background talk: utterances with pauses, generated from the scene seed.
function background(level,from,to,rand){
 const out=[];let t=from,i=0;
 while(t<to-600){
  const text=TEXT.background[Math.floor(rand()*TEXT.background.length)];
  const len=Math.min(speechMsFor(text),to-t);
  out.push({id:'bg'+(i++),kind:'background',text,at:t,lengthMs:len,level:level*(0.85+0.3*rand())});
  t+=len+400+Math.floor(rand()*900);
 }
 return out;
}

const A=LEVEL_ASSUMPTIONS;
// Each scene: durationMs, sources(rand) and the expectation used in scoring.
export const SCENES=Object.freeze({
 'quiet-question':{label:'Foreground question, quiet room',durationMs:14000,
  sources:()=>[ask('q1',TEXT.question,1000)]},
 'music-soft':{label:'Soft music only (no one speaking to Jeremiah)',durationMs:30000,
  sources:()=>[music(A.musicSoft,0,30000)]},
 'music-loud':{label:'Loud music only',durationMs:30000,
  sources:()=>[music(A.musicLoud,0,30000)]},
 'background-far':{label:'Background speech across the room only',durationMs:30000,
  sources:r=>background(A.backgroundFar,500,30000,r)},
 'background-near':{label:'Background speech near the device only',durationMs:30000,
  sources:r=>background(A.backgroundNear,500,30000,r)},
 'question-over-music':{label:'Foreground question over loud music',durationMs:16000,
  sources:()=>[music(A.musicLoud,0,16000),ask('q1',TEXT.question,3000)]},
 'question-over-background':{label:'Foreground question while someone nearby talks',durationMs:16000,
  sources:r=>[...background(A.backgroundNear,0,16000,r),ask('q1',TEXT.question,3000)]},
 'follow-up':{label:'Question, answer, then an intentional follow-up',durationMs:32000,
  sources:()=>[ask('q1',TEXT.question,1000),ask('q2',TEXT.followUp,{after:'replyEnd',ofIntended:'q1',delayMs:1200})]},
 'interruption':{label:'Question, then the learner talks over the answer',durationMs:32000,
  sources:()=>[ask('q1',TEXT.question,1000),ask('q2',TEXT.interruption,{after:'onset',ofIntended:'q1',delayMs:1500})]},
});

// Level of one source at time t (ms). Speech has syllables and word gaps;
// music has a beat. `noise` is the scene's per-frame jitter source.
export function sourceLevel(s,t,noise){
 if(!Number.isFinite(s.at)||t<s.at||t>=s.at+s.lengthMs)return 0;
 const u=t-s.at;
 if(s.kind==='music')return s.level*(0.75+0.25*Math.sin(2*Math.PI*u/500))*(0.9+0.2*noise());
 const ramp=Math.min(1,u/60);
 const syll=(u%240)<180?0.85+0.3*noise():0.25;
 const gap=(u%1200)>1000?0.15:1;
 return s.level*ramp*syll*gap;
}
export function echoLevel(noise,u,residual=LEVEL_ASSUMPTIONS.echoResidual){return residual*((u%240)<180?0.7+0.6*noise():0.3);}

export function sceneRandom(seed){return rng(seed);}
