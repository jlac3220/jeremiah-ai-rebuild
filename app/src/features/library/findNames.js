// "Is there a way to extract the preacher if their name isn't on the title?" (owner, Jan 2
// 2027). Goes through sermons with no name, one at a time. The server keeps each answer, so
// stopping or leaving loses nothing and nothing is looked at twice.
import {ask} from '../extract/extractJob.js';
const STOP=new Set(['no-credit','budget','budget-check','google-limit','offline','owner-only','401','gemini-key','youtube-key','youtube','library-off','off']);
let now=null,halt=false;const ears=new Set(),tell=x=>{now={...now,...x};for(const f of ears)f(now);};
export const names=()=>now;
export const onNames=f=>{ears.add(f);return()=>ears.delete(f);};
export const stopNames=()=>{halt=true;tell({stopping:true});};
// Minutes it will watch: the quarter where the message starts, then a little earlier if needed.
export const minutesFor=list=>list.reduce((t,x)=>{const s=x.seconds||4800;return t+(Math.min(1200,s*.25)+Math.min(1200,s*.2))/60;},0);
export const HOURS=8;
export async function findNames(list,where,{send=ask,pause=60_000}={}){
 if(now?.going)return now;
 halt=false;now=null;tell({going:true,where,total:list.length,done:0,found:[],missed:0,why:'',stopping:false,title:''});
 let lock=null;try{lock=await globalThis.navigator?.wakeLock?.request('screen');}catch{/* it still works */}
 try{
  for(const x of list){
   if(halt)break;
   tell({title:x.title});
   try{
    for(let part=0;part<2;part++){
     let r;for(;;){try{r=await send('who',{id:x.id,part});break;}catch(e){if(e.reason!=='gate_limit'||halt)throw e;await new Promise(t=>setTimeout(t,pause));}}
     if(r.name)tell({found:[{id:x.id,title:x.title,name:r.name,how:r.how},...now.found]});
     if(r.last)break;
    }
   }catch(e){if(STOP.has(e.reason)){tell({why:e.reason});break;}if(halt)break;tell({missed:now.missed+1});}
   tell({done:now.done+1});
  }
 }finally{try{await lock?.release();}catch{/* already let go */}tell({going:false,title:''});}
 return now;
}
