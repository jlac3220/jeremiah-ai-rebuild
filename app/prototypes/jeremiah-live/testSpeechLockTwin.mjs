// TEST DOUBLE ONLY: JS twins of the durable speech-lock Lua scripts
// (voice/durableState.mjs SPEECH_RESERVE / SPEECH_FINISH / SPEECH_RECOVER)
// over a plain Map, for the in-memory Redis doubles in test-voice.mjs and
// test-latency.mjs. test-durable.mjs runs the REAL Lua against a throwaway
// local redis-server and checks the same cases. Never import from runtime code.
import * as DS from './voice/durableState.mjs';
// Returns undefined when `script` is not a speech-lock script.
export function speechLockTwin(kv,script,keys,args){
 if(script===DS.SPEECH_RESERVE){
  if(kv.has(keys[2]))return 'rejected';
  const l=kv.get(keys[3]);let mine=false;
  if(l!=null){const [n,t]=String(l).split('|');if(n===String(args[6]))mine=true;else return Number.isFinite(Number(t))&&Number(args[7])-Number(t)<Number(args[8])?'busy':'unconfirmed';}
  for(let i=0;i<2;i++)if(Number(kv.get(keys[i])||0)+Number(args[i*3+2])>Number(args[i*3]))return 'ceiling';
  for(let i=0;i<2;i++)kv.set(keys[i],Number(kv.get(keys[i])||0)+Number(args[i*3+2]));
  if(!mine)kv.set(keys[3],args[6]+'|'+args[7]);
  return 'ok';
 }
 if(script===DS.SPEECH_FINISH){
  const l=kv.get(keys[1]);
  if(l==null||!String(l).startsWith(args[0]+'|'))return 'not-owner';
  if(args[1]==='rejected')kv.set(keys[0],'1');
  kv.delete(keys[1]);
  return args[1]==='rejected'?'rejected-recorded':'released';
 }
 if(script===DS.SPEECH_RECOVER){if(kv.get(keys[0])===args[0]){kv.delete(keys[0]);return 1;}return 0;}
 return undefined;
}
