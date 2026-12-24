// The owner can make his next call two minutes long, to hear how Jeremiah wraps up when
// time runs out. Used once, then gone.
const KEY='jeremiah.shortCall.v1';
export function shortCallSet(){try{return localStorage.getItem(KEY)==='1';}catch{return false;}}
export function setShortCall(on){try{if(on)localStorage.setItem(KEY,'1');else localStorage.removeItem(KEY);}catch{/* no storage */}}
export function takeShortCall(){const on=shortCallSet();if(on)setShortCall(false);return on;}
