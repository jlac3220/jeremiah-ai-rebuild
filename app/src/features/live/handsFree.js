// Hands-free turn-taking for "Talk with Jeremiah" (assignment #81 7390915920:
// "microphone listening ... automatic turn-taking and interruption").
//
// A pure, clock-driven voice-activity detector. The page feeds it one
// microphone level (RMS, 0..1) every frame; it decides when the learner
// STARTED speaking (start recording; if Jeremiah is talking, that is a
// barge-in and his audio stops) and when they FINISHED (stop recording and
// send the turn). It never sends audio itself and holds no audio.
//
// Safety and cost: nothing here changes what Jeremiah may say. Every turn
// still goes through the server's full gate. The detector only decides WHEN a
// turn ends. To avoid paying for noise, a "turn" shorter than minSpeechMs of
// actual voice is discarded locally and never sent. While Jeremiah is
// speaking the start threshold is raised (echo from the speaker must not
// interrupt him) and the voice must be sustained for bargeInHoldMs.
export const HANDS_FREE_DEFAULTS=Object.freeze({
 // A frame is "voice" when its level is above max(minLevel, floor*ratio).
 minLevel:0.012,ratio:2.6,
 // While Jeremiah's audio plays: stricter, to ignore echo.
 speakingMinLevel:0.045,speakingRatio:4.5,
 startHoldMs:240,      // voice this long starts a turn
 bargeInHoldMs:420,    // ...or this long while Jeremiah is speaking
 endSilenceMs:850,     // this much silence ends the turn
 minSpeechMs:380,      // less voiced time than this is noise: discarded
 maxTurnMs:14500,      // the server refuses turns over 15 s
 floorAlpha:0.04,      // noise-floor adaptation (only on non-voice frames)
 // Candidate, OFF (0) in the live client: while a BARGE-IN is pending
 // (Jeremiah's audio playing), tolerate this many ms of non-voice frames
 // (syllable dips) before cancelling. Turn starts outside playback are
 // unaffected. Evaluated only in the offline comparison (#81 7418310357,
 // prototypes/jeremiah-live/STT_COMPARISON.md).
 bargeInGapMs:0,
 // Candidate, ON (true) in the live client: adapt the noise floor while
 // Jeremiah's audio plays. The floor then tracks his echo, which raises the
 // barge-in threshold (speakingRatio x floor). false freezes the floor
 // during playback. Offline comparison only.
 adaptFloorDuringPlayback:true,
});

export function createTurnDetector(options={}){
 const c={...HANDS_FREE_DEFAULTS,...options};
 let floor=c.minLevel/c.ratio;
 let state='idle';            // idle | pending | speaking
 let pendingSince=0,turnStart=0,lastVoice=0,voicedMs=0,lastT=null,pendingQuietMs=0;
 const threshold=speaking=>speaking?Math.max(c.speakingMinLevel,floor*c.speakingRatio):Math.max(c.minLevel,floor*c.ratio);
 return {
  // level: RMS 0..1, t: monotonic ms, jeremiahSpeaking: his audio is playing.
  // Returns null or one event:
  //  {type:'pending'}  first voiced frame: the page may start its recorder now
  //                    (pre-roll, so the first syllable is not clipped);
  //  {type:'cancel'}   it was not speech: drop that recording, nothing sent;
  //  {type:'start',bargeIn}  a turn has begun (stop Jeremiah's audio);
  //  {type:'end',voicedMs,durationMs,capped,lastVoiceAt}  send the turn;
  //  {type:'discard',reason}  too little voice: drop it, nothing sent.
  frame(level,t,{jeremiahSpeaking=false}={}){
   const dt=lastT===null?0:Math.max(0,Math.min(200,t-lastT));lastT=t;
   const voice=Number.isFinite(level)&&level>threshold(jeremiahSpeaking&&state!=='speaking');
   if(!voice&&state!=='speaking'&&(c.adaptFloorDuringPlayback||!jeremiahSpeaking))floor=floor+(Math.max(0,Math.min(level||0,0.2))-floor)*c.floorAlpha;
   if(state==='idle'){
    if(voice){state='pending';pendingSince=t;pendingQuietMs=0;return {type:'pending'};}
    return null;
   }
   if(state==='pending'){
    if(!voice){
     pendingQuietMs+=dt;
     if(!jeremiahSpeaking||pendingQuietMs>c.bargeInGapMs){state='idle';return {type:'cancel'};}
     return null;
    }
    pendingQuietMs=0;
    if(t-pendingSince>=(jeremiahSpeaking?c.bargeInHoldMs:c.startHoldMs)){
     state='speaking';turnStart=pendingSince;lastVoice=t;voicedMs=t-pendingSince;
     return {type:'start',bargeIn:Boolean(jeremiahSpeaking)};
    }
    return null;
   }
   // speaking
   if(voice){lastVoice=t;voicedMs+=dt;}
   const durationMs=t-turnStart;
   if(t-lastVoice>=c.endSilenceMs||durationMs>=c.maxTurnMs){
    state='idle';
    if(voicedMs<c.minSpeechMs)return {type:'discard',reason:'too-short',voicedMs,durationMs};
    // lastVoiceAt: the last voiced frame, i.e. the true end of speech. The
    // owner's latency figure is measured from here, so it includes the
    // endSilenceMs wait instead of hiding it (#81 7414709458).
    return {type:'end',voicedMs,durationMs,capped:durationMs>=c.maxTurnMs,lastVoiceAt:lastVoice};
   }
   return null;
  },
  // The page ended/muted the turn itself.
  reset(){state='idle';lastT=null;},
  get state(){return state;},
  get floor(){return floor;},
 };
}

// RMS of a time-domain frame from an AnalyserNode (Float32 -1..1).
export function rms(samples){
 if(!samples||!samples.length)return 0;
 let s=0;for(let i=0;i<samples.length;i++)s+=samples[i]*samples[i];
 return Math.sqrt(s/samples.length);
}
