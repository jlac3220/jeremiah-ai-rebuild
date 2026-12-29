// John 3:5 as he reads it in public/welcome/john-3-5.mp3 (cut from his John 3). The four
// phrases start and stop where the recording does; inside one, a word's time follows its length.
const PHRASES=[
 ['Jesus answered,',0,.8],
 ['Verily, verily, I say unto thee,',1.18,2.78],
 ['Except a man be born of water and of the Spirit,',3.16,5.51],
 ['he cannot enter into the kingdom of God.',5.88,7.64],
];
const TIMED=PHRASES.flatMap(([text,from,to])=>{
 const words=text.split(' '),all=words.reduce((n,w)=>n+w.length+1,0);let at=from;
 return words.map(w=>{const start=at;at+=(to-from)*(w.length+1)/all;return [w,start];});
});
export const JOHN_3_5=Object.freeze(TIMED.map(([w])=>w));
export const wordsLit=t=>TIMED.filter(([,start])=>start<=t+.04).length;
