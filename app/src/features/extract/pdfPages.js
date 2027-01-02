// A PDF's words, page by page, read on his own device. Loaded only when a PDF is opened.
const oops=reason=>Object.assign(new Error(reason),{reason});
export const MAX_PDF=60_000_000;
export async function pdfPages(data){
 if(data.byteLength>MAX_PDF)throw oops('pdf-big');
 const {getDocumentProxy}=await import('unpdf');
 let doc;
 // The reader keeps the bytes it is given, so it gets a copy: the original is saved.
 try{doc=await getDocumentProxy(new Uint8Array(data.slice(0)));}catch(e){throw oops(e?.name==='PasswordException'?'pdf-locked':'pdf-bad');}
 const pages=[];
 for(let i=1;i<=doc.numPages;i++){
  const page=await doc.getPage(i),{items}=await page.getTextContent();
  pages.push(items.map(t=>(t.str||'')+(t.hasEOL?'\n':'')).join('').replace(/(\p{L})-\n(\p{Ll})/gu,'$1$2').replace(/[ \t]+/g,' ').trim());
  page.cleanup?.();
 }
 const info=await doc.getMetadata().then(m=>m?.info||{}).catch(()=>({}));
 const tidy=s=>typeof s==='string'?s.replace(/\s+/g,' ').trim().slice(0,160):'';
 const title=tidy(info.Title);
 return {pages,title:/^(untitled|microsoft word|microsoft powerpoint|document\d*$|slide 1$)|\.(docx?|pptx?|indd|qxd|pdf)$/i.test(title)?'':title,author:/^(anonymous|user|admin|owner|unknown)$/i.test(tidy(info.Author))?'':tidy(info.Author)};
}
// As many pages from `from` (1 = the first) as fit in one go.
export const ONE_GO=110_000;
export function lastThatFits(pages,from){let n=0,to=from-1;while(to<pages.length){n+=pages[to].length+1;if(n>ONE_GO&&to>=from)break;to++;}return Math.max(from,to);}
