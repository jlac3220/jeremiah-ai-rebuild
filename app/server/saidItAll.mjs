// Word for word. His first John 3 left out "so is every one that is born of the
// Spirit" (Dec 24 2026), so every part is written back out and compared with the
// verse. Spelling differs (Judea, says); a run of missing or extra words does not pass.
const words=t=>t.toLowerCase().replace(/[\u2018\u2019']/g,'').match(/[a-z\u00e6]+/g)||[];
export function saidItAll(text,heard){
 const a=words(text),b=words(heard),n=a.length,m=b.length,t=Array.from({length:n+1},()=>new Uint16Array(m+1));
 for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)t[i][j]=a[i]===b[j]?t[i+1][j+1]+1:Math.max(t[i+1][j],t[i][j+1]);
 let i=0,j=0,lost=0,extra=0;
 const gap=()=>lost-extra>=3||extra-lost>=3||lost>=7;
 while(i<n||j<m){
  if(i<n&&j<m&&a[i]===b[j]){if(gap())return false;lost=extra=0;i++;j++;}
  else if(j>=m||(i<n&&t[i+1][j]>=t[i][j+1])){lost++;i++;}
  else{extra++;j++;}
 }
 return !gap()&&t[0][0]>=n*.85;
}
