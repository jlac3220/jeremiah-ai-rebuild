import {useEffect,useState} from 'react';
import {STARTING_LIST,cleanList} from '../../core/practice/mainVerses.js';
import {createOwnerPasskeyClient,passkeyProblem,passkeySupported} from '../live/ownerPasskeyClient.js';

const DOOR='/api/jeremiah/ask?main=',SAVED='jeremiah.practice.main.v1',OWNER='jeremiah.owner.device';
const read=(k,f)=>{try{return JSON.parse(localStorage.getItem(k))??f;}catch{return f;}};
const write=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));}catch{/* optional */}};

// The list everyone sees, and for the owner alone, the way to change it. The server
// checks the passkey on every change; this only decides what to show.
export default function useMainVerses(){
 const [list,setList]=useState(()=>{const l=cleanList(read(SAVED,null));return l.length?l:[...STARTING_LIST];});
 const [owner,setOwner]=useState(()=>read(OWNER,false)===true);
 const keep=verses=>{const l=cleanList(verses);setList(l);write(SAVED,l);};
 useEffect(()=>{
  let live=true;
  fetch(DOOR+'list',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(d=>{if(live&&Array.isArray(d?.verses))keep(d.verses);}).catch(()=>{});
  if(passkeySupported())createOwnerPasskeyClient().status().then(s=>{if(live&&s.verified){setOwner(true);write(OWNER,true);}}).catch(()=>{});
  return ()=>{live=false;};
 },[]);
 // Resolves to a line for him to read when it didn't save, or ''.
 async function change(action,reference){
  const send=()=>fetch(DOOR+action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({reference})});
  try{
   let r=await send();
   if(r.status===403){try{await createOwnerPasskeyClient().verify();}catch(e){return passkeyProblem(e);}r=await send();}
   const d=await r.json().catch(()=>({}));
   if(!r.ok)return d.error||'That didn’t save. Please try again.';
   keep(d.verses);return '';
  }catch{return 'No connection. Please try again.';}
 }
 return {list,owner,change};
}
