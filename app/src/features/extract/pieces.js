// Long words in pieces a search can point to, broken where a sentence ends.
export const pieces=(text,size=1100)=>{const out=[];let now='';for(const s of text.split(/(?<=[.!?])\s+|\n+/)){if(now&&now.length+s.length>size){out.push(now);now='';}now+=(now?' ':'')+s;while(now.length>size*1.5){out.push(now.slice(0,size));now=now.slice(size);}}if(now.trim())out.push(now);return out;};
