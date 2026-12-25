// The common questions the owner has answered and approved (server/basicAnswers.mjs).
// In Basic these are answered at once and cost nothing. Only the same question gets one:
// anything asked another way, or later in a conversation, is answered fresh as always.
const plain=t=>String(t||'').toLowerCase().replace(/\([^)]*\d+:\d+[^)]*\)\s*$/,'').replace(/[’'‘]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const LEAD=/^(?:(?:hi|hello|hey|so|ok|okay|well|please|jeremiah|but|and) )+/;
export const questionKey=t=>plain(t).replace(LEAD,'');
export function commonAnswer(list,question){
 const k=questionKey(question);if(!k)return null;
 return (list||[]).find(a=>[a.question,...(a.ways||[])].some(w=>questionKey(w)===k))||null;
}
// Quoted words that are not word for word King James. One or two words can be pointed at.
const words=t=>plain(String(t));
export const bibleWords=books=>' '+books.map(b=>b.chapters.map(c=>c.map(words).join(' ')).join(' | ')).join(' | ')+' ';
export function notKjv(answer,bible){
 return [...String(answer).matchAll(/[“"]([^”"]+)[”"]/g)].map(m=>m[1]).filter(q=>words(q).split(' ').length>2&&!bible.includes(' '+words(q)+' '));
}
let kept=null;
export function loadCommonAnswers(fetcher=globalThis.fetch?.bind(globalThis)){
 return kept||=Promise.resolve().then(()=>fetcher('/api/jeremiah/ask?answers=list',{cache:'no-store'})).then(r=>r.ok?r.json():null).then(d=>Array.isArray(d?.answers)?d.answers:[]).catch(()=>{kept=null;return [];});
}
export const forgetCommonAnswers=()=>{kept=null;};
