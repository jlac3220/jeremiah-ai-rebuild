// Which voice he speaks with on a call. The owner is choosing (Dec 23 2026: "I
// don't really like the voice either"): Ash is from OpenAI's older set, the
// others were made for live calls. The choice stays on this device until one is
// made his voice everywhere. server/liveTalkHandler.mjs holds the same list.
export const VOICES=Object.freeze([
 {id:'cedar',name:'Cedar',about:'American'},
 {id:'meridian',name:'Meridian',about:'American'},
 {id:'cinder',name:'Cinder',about:'Southern'},
 {id:'ash',name:'Ash',about:'the one he has now'},
]);
const KEY='jeremiah.hisVoice.v1';
export function trialVoice(){try{const v=localStorage.getItem(KEY);return VOICES.some(x=>x.id===v)?v:'';}catch{return '';}}
export function setTrialVoice(id){try{localStorage.setItem(KEY,id);}catch{/* this visit only */}}
