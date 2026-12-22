// The flame's state from the Live call's phase (realtimeTalkClient phases),
// and hands-free practice's "listen only when I tap" switch for noisy rooms.
export const TAP_KEY='jeremiah.practice.tapToTalk.v1';

export function flameState(phase,live){
 if(phase==='error')return 'error';
 if(!live)return 'idle';
 if(phase==='connecting')return 'connecting';
 if(phase==='speaking')return 'speaking';
 if(phase==='talking'||phase==='user-speaking')return 'talking';
 if(phase==='thinking')return 'thinking';
 return 'listening';
}
export function tapToTalkOn(storage){try{return storage?.getItem(TAP_KEY)==='on';}catch{return false;}}
export function setTapToTalk(storage,on){try{if(on)storage?.setItem(TAP_KEY,'on');else storage?.removeItem(TAP_KEY);}catch{/* optional */}}
