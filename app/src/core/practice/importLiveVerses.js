// The retired Live practice screen saved only a schedule (spacedRepetition.js),
// not dated evidence, so its verses never appeared in My verses. This brings
// them over once, as "Ready to say it": the mastery rule (masteryEvidence.js)
// counts only dated recalls, so one clean recall turns each one gold. Verse
// text is read again from the KJV source. Tries again later if that is offline.
import {loadProgress} from './spacedRepetition.js';
import {loadLedger,passageKey} from './masteryEvidence.js';
import {loadLessonStore,rememberLesson,saveLessonStore} from './memoryLesson.js';
import {referenceForId,resolveItems} from './practiceHome.js';

export const IMPORT_KEY='jeremiah.practice.liveImport.v1';
export async function importLiveVerses(storage,{fetcher}={}){
 try{if(!storage||storage.getItem(IMPORT_KEY))return null;}catch{return null;}
 const saved=loadProgress(storage).items;
 const ids=Object.keys(saved).filter(id=>saved[id].box>=1&&referenceForId(id));
 const items=ids.length?await resolveItems(ids,{fetcher}):[];
 const before=loadLessonStore(storage),ledger=loadLedger(storage);
 let store=before;
 for(const item of items){
  const key=passageKey(item);
  if(ledger.items[key]||store.items[key])continue;
  store=rememberLesson(store,item,{stage:'whole',n:item.phrases?.length||1,ordered:true},saved[item.id].lastPracticedAt||0);
 }
 store={...store,current:before.current};
 if(items.length===ids.length)try{storage.setItem(IMPORT_KEY,'done');}catch{/* optional */}
 if(Object.keys(store.items).length===Object.keys(before.items).length)return null;
 saveLessonStore(storage,store);
 return store;
}
