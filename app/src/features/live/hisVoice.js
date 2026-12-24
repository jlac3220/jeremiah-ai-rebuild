// Which voice he speaks with on a call. The owner chose Cedar by ear (Dec 24
// 2026). The others stay for comparing, on this device only. server/liveTalkHandler.mjs holds the same list.
export const VOICES=Object.freeze([
 {id:'cedar',name:'Cedar',about:'his voice now'},
 {id:'meridian',name:'Meridian',about:'American'},
 {id:'cinder',name:'Cinder',about:'Southern'},
 {id:'ash',name:'Ash',about:'the one he had before'},
]);
const KEY='jeremiah.hisVoice.v1';
export function trialVoice(){try{const v=localStorage.getItem(KEY);return VOICES.some(x=>x.id===v)?v:'';}catch{return '';}}
export function setTrialVoice(id){try{localStorage.setItem(KEY,id);}catch{/* this visit only */}}
