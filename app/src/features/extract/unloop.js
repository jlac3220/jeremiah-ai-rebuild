// The listener can get stuck on a song or an "Amen" and write it thousands of times (it did,
// Jan 2 2027), which also swallows whatever was preached next. This folds the repeats.
const count=s=>(s.match(/\S+/g)||[]).length,same=s=>s.toLowerCase().replace(/[^a-z0-9 ]/g,'').trim();
export function unloop(text){
 const all=String(text||'').match(/[^.!?\n]+(?:[.!?]+["”’)]*|\n|$)\s*/g)||[],keys=all.map(same),out=[];let cut=0;
 for(let i=0;i<all.length;){
  let folded=false;
  for(let p=1;p<=40&&!folded;p++){
   let n=1;while(i+(n+1)*p<=all.length&&keys.slice(i,i+p).every((k,x)=>k===keys[i+n*p+x]))n++;
   // Saying something three times is preaching. Five times over in a row is a stuck listener.
   if(n>=5){for(let x=0;x<p;x++)out.push(all[i+x]);cut+=count(all.slice(i+p,i+n*p).join(' '));i+=n*p;folded=true;}
  }
  if(!folded)out.push(all[i++]);
 }
 return {text:out.join('').trim(),cut};
}
// Enough repeating that real words were probably lost behind it.
export const stuck=cut=>cut>=250;
export const loopedIn=texts=>(texts||[]).some(t=>typeof t==='string'&&stuck(unloop(t).cut));
