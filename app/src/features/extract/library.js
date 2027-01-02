// A library file: many PDFs in one, already titled and sorted, made for him by Claude.
// "JLIB1\n", the length of the list (4 bytes), the list as JSON, then the PDFs in order.
import {getNote,putNote,putPiece} from '../notes/notesStore.js';
import {lastThatFits} from './pdfPages.js';
// Read a slice at a time, so a big one never has to fit in the phone's memory.
export const isLibrary=async file=>await file.slice(0,6).text()==='JLIB1\n';
export async function addLibrary(file,onEach){
 const long=new DataView(await file.slice(6,10).arrayBuffer()).getUint32(0);
 let list;try{list=JSON.parse(await file.slice(10,10+long).text());}catch{throw Object.assign(new Error('cut'),{reason:'library'});}
 let at=10+long,added=0,had=0;
 for(const [i,x] of list.entries()){
  const piece=file.slice(at,at+x.size);at+=x.size;const id='lib-'+x.id;
  if(piece.size!==x.size)throw Object.assign(new Error('cut'),{reason:'library'});
  if(await getNote(id)){had++;continue;}
  const data=await piece.arrayBuffer();
  const readable=x.pages.join('').length>=300;
  if(x.size)await putPiece({noteId:id,index:0,data,type:'application/pdf'});
  await putNote({id,folder:'Links',kind:'pdf',shelf:x.shelf,link:'',title:x.title,source:x.source||'',author:x.author||'',file:x.file,audio:'',ms:0,createdAt:Date.now()-i,pages:readable?x.pages:[],todo:readable?{from:1,to:lastThatFits(x.pages,1)}:null,done:[],texts:[],parts:1,state:'saved',reason:readable?'':'pdf-scan'});
  added++;onEach?.(i+1,list.length);
 }
 return {added,had};
}
