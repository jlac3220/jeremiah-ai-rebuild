import {DAYS_KEY} from './practice/practiceHome.js';
import {dayKey} from './bible/bibleReading.js';
// This week, Sunday to Saturday: a day counts when a verse was practiced or a
// chapter was marked read.
const NAMES=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
export function practiceDays(storage){try{const d=JSON.parse(storage?.getItem(DAYS_KEY)||'[]');return new Set(Array.isArray(d)?d:[]);}catch{return new Set();}}
export function weekOf(practice,reading={},now=Date.now()){
 const t=new Date(now);
 return NAMES.map((name,i)=>{
  const key=dayKey(new Date(t.getFullYear(),t.getMonth(),t.getDate()-t.getDay()+i,12).getTime());
  return {key,name,letter:name[0],done:practice.has(key)||Boolean(reading?.[key]),today:i===t.getDay(),future:i>t.getDay()};
 });
}
