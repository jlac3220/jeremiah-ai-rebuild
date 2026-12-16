// Controlled speech path: the pre-playback gate (assignment #81 7383105978).
// The ONLY way audio or captions reach the learner in the controlled design.
// The sink (a TTS player in production, a recorder in tests) is called only
// with text that the session's turn authorizer approved, for the CURRENT
// learner turn, with no interruption since that turn began, before the
// authorization expires, exactly once. Captions are the approved text,
// delivered in the same call. There is no API to pass provider audio,
// partial transcripts or model captions through.
// DETERMINISTIC: no model is involved in deciding what may play.
export function createSpeechChannel({authorizer,sink,clock=()=>Date.now(),maxTurnLatencyMs=15000,log=()=>{}}={}){
 if(typeof authorizer?.redeem!=='function')throw new Error('Turn authorizer required');
 if(typeof sink?.play!=='function'||typeof sink?.stop!=='function')throw new Error('Audio sink must implement play and stop');
 let turn=0,epoch=0,turnEpoch=0,turnStartedAt=clock(),closed=false;
 const dropped={unapproved:0,stale:0,interrupted:0,late:0,tampered:0,closed:0};
 const drop=(why,turnId)=>{dropped[why]++;log('speech.dropped',{why,turnId});return {played:false,reason:why};};
 return Object.freeze({
  // A new learner turn started (final or partial speech detected). Stops
  // whatever is playing; older decisions can no longer play.
  beginTurn(turnId){
   if(!Number.isInteger(turnId)||turnId<=turn)return false;
   turn=turnId;epoch++;turnEpoch=epoch;turnStartedAt=clock();
   authorizer.beginTurn?.(turnId);
   try{sink.stop();}catch{}
   return true;
  },
  // Barge-in: the learner spoke over Jeremiah. Stop now; anything pending
  // for this turn is discarded.
  interrupt(){epoch++;try{sink.stop();}catch{}},
  async deliver(decision){
   if(closed)return drop('closed',decision?.turnId);
   const auth=decision?.authorization;
   if(!auth||!decision.speech)return drop('unapproved',decision?.turnId);
   if(auth.turnId!==turn||decision.turnId!==turn)return drop('stale',auth.turnId);
   // Interrupted after this turn began (barge-in while the answer was pending).
   if(epoch!==turnEpoch)return drop('interrupted',auth.turnId);
   if(clock()-turnStartedAt>maxTurnLatencyMs)return drop('late',auth.turnId);
   // Redeem consumes the authorization; text must match what was approved.
   const ok=authorizer.redeem(auth,decision.speech.text);
   if(!ok){
    // Distinguish tampering from reuse/expiry only for the log.
    return drop(clock()>auth.expiresAt?'late':'tampered',auth.turnId);
   }
   await sink.play({text:ok.text,captions:ok.text,turnId:ok.turnId});
   return {played:true};
  },
  close(){closed=true;epoch++;try{sink.stop();}catch{}},
  stats:()=>Object.freeze({turn,epoch,dropped:Object.freeze({...dropped})}),
 });
}
