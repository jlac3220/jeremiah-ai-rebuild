// Notes live on this device only (IndexedDB): the words, and the recording in
// short pieces so a crash or a dead battery never loses more than the last one.
const DB='jeremiah-notes',VERSION=1;
let opening=null;
function open(){
 opening=opening||new Promise((resolve,reject)=>{
  const r=indexedDB.open(DB,VERSION);
  r.onupgradeneeded=()=>{const db=r.result;
   db.createObjectStore('notes',{keyPath:'id'});
   db.createObjectStore('pieces',{keyPath:['noteId','index']}).createIndex('note','noteId');};
  r.onsuccess=()=>{r.result.onclose=()=>{opening=null;};resolve(r.result);};
  r.onerror=()=>{opening=null;reject(r.error);};
 });
 return opening;
}
async function run(store,mode,work){
 const db=await open();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(store,mode);let req;
  try{req=work(tx.objectStore(store));}catch(e){reject(e);return;}
  tx.oncomplete=()=>resolve(req?.result);tx.onerror=tx.onabort=()=>reject(tx.error||new Error('storage'));
 });
}
export const listNotes=async()=>(await run('notes','readonly',s=>s.getAll())).sort((a,b)=>b.createdAt-a.createdAt);
export const getNote=id=>run('notes','readonly',s=>s.get(id));
export const putNote=note=>run('notes','readwrite',s=>s.put(note));
export const putPiece=piece=>run('pieces','readwrite',s=>s.put(piece));
export const getPieces=noteId=>run('pieces','readonly',s=>s.index('note').getAll(noteId)).then(l=>l.sort((a,b)=>a.index-b.index));
export const deletePieces=noteId=>run('pieces','readwrite',s=>{const r=s.index('note').openKeyCursor(noteId);r.onsuccess=()=>{const c=r.result;if(c){s.delete(c.primaryKey);c.continue();}};});
export const deleteNote=async id=>{await deletePieces(id);await run('notes','readwrite',s=>s.delete(id));};
