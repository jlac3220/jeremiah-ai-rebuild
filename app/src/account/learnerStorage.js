// Sync lesson milestones, reading locations and practice. Leave raw drafts and chat out.
const practice = /^jeremiah\.practice\.(?:(?:mastery|lesson|days|weak|where)\.)?v1$/;
const belongs = key=>practice.test(key)||['jeremiah.bible.reading.v1','jeremiah-bible-reader-last'].includes(key);
const lesson = key => key.startsWith('jeremiah-learning-state:');
const fields = ['standardId','curriculumVersion','sourceRevision','presetId','currentMoveId',
 'completedMoveIds','attemptsByMove','evidenceIds','misconceptions','milestones','lastUpdatedAt'];
// Where they are in the spoken lesson, how each question went and what they passed over, so
// What to study and the percent are the same on their other devices.
const kept=['sceneIndex','sceneId','aloud','feedback','skippedMoveIds','standardEvidence'];
function trimmed(s,again=true){
 const x=s.experience,safe=Object.fromEntries(fields.map(f=>[f,s[f]]));
 safe.experience=Object.fromEntries(kept.map(k=>[k,x?.[k]]));
 if(again&&x?.earlierLesson?.currentMoveId)safe.experience.earlierLesson=trimmed(x.earlierLesson,false);
 return safe;
}
function snapshot(data) {
 const out = {};
 for (const [key,value] of data) {
  if (belongs(key)) out[key]=value;
  if (lesson(key)) {
   out[key]=JSON.stringify(trimmed(JSON.parse(value)));
  }
 }
 return out;
}
let selected;
export function closeProfile(){ selected=undefined; }
export function learnerStorage() {
 if (selected) return selected;
 return window.localStorage;
}
export function openProfile(row,write,status) {
 const data=new Map(Object.entries(row?.progress||{}).filter(([k,v])=>
  (lesson(k)||belongs(k)) && typeof v==='string'));
 let revision=row?.revision||0, pending=false, saving=false, timer;
 async function flush(){
  if(saving||!pending)return;
  saving=true;
  try{
   while(pending){
    pending=false;
    const next=await write(snapshot(data),revision);
    if(next!==revision+1)throw Error('conflict');
    revision=next;
   }
   status('Saved');
  }catch{
   pending=true;
   status('Unsaved · check connection or reload if edited elsewhere');
  }finally{saving=false;}
 }
 function change(){
  pending=true;
  status('Saving…');
  clearTimeout(timer);
  timer=setTimeout(flush,350);
 }
 selected={
  getItem(key){return data.get(key)??null;},
  setItem(key,value){data.set(key,value);if(lesson(key)||belongs(key))change();},
  removeItem(key){data.delete(key);if(lesson(key)||belongs(key))change();}
 };
 return {flush,busy:()=>pending||saving};
}
