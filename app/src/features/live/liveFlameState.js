// The floating flame's state from the Live call's phase (realtimeTalkClient
// phases), and the "always listening" advanced switch (owner, Dec 13 2026:
// "I want the advanced features available, then we can shut them off").
export const ALWAYS_KEY='jeremiah.live.alwaysListening.v1';

export function flameState(phase,live){
 if(phase==='error')return 'error';
 if(!live)return 'idle';
 if(phase==='connecting')return 'connecting';
 if(phase==='speaking')return 'speaking';
 if(phase==='talking'||phase==='user-speaking')return 'talking';
 if(phase==='thinking')return 'thinking';
 return 'listening';
}
export function alwaysListeningOn(storage){try{return storage?.getItem(ALWAYS_KEY)==='on';}catch{return false;}}
export function setAlwaysListening(storage,on){try{if(on)storage?.setItem(ALWAYS_KEY,'on');else storage?.removeItem(ALWAYS_KEY);}catch{/* optional */}}
