import {useLayoutEffect,useRef,useState} from 'react';

// A separate measuring copy uses the same type, line height and column width.
// Keep every verse intact. An exceptionally long verse gets a scrollable leaf.
export function makeLeaves(heights,limit){
 const pages=[];
 let used=0;
 heights.forEach((h,i)=>{
  if(!i||used+h>limit){pages.push([]);used=0}
  pages[pages.length-1].push(i);
  used+=h;
 });
 return pages;
}

export default function ChapterPages({verses,fontSize,highlight,end,heard,focus,onTurn,onLast,
  previous,next,canPrev,canNext,label,read,mark,undo,showProgress}){
 const measuring=useRef(null),body=useRef(null),finger=useRef(null);
 const [pages,setPages]=useState([]);
 const [anchor,setAnchor]=useState(highlight||verses[0]?.verse);
 const [moved,setMoved]=useState(false);
 const page=Math.max(0,pages.findIndex(list=>list.some(i=>verses[i]?.verse===anchor)));
 const last=pages.length>0&&page===pages.length-1;
 useLayoutEffect(()=>{
  const el=measuring.current;
  const layout=()=>{
   if(!el.clientHeight||!el.clientWidth)return;
   setPages(makeLeaves(Array.from(el.children,v=>v.getBoundingClientRect().height),el.clientHeight-2));
  };
  layout();
  const observer=new ResizeObserver(layout);
  observer.observe(el);
  return ()=>observer.disconnect();
 },[verses,fontSize]);
 useLayoutEffect(()=>{if(highlight){setAnchor(highlight);setMoved(false)}},[highlight]);
 // Read aloud: the page turns with him.
 useLayoutEffect(()=>{if(heard){setAnchor(heard);setMoved(true);}},[heard]);
 useLayoutEffect(()=>{onLast(last)},[last,onLast]);
 useLayoutEffect(()=>{if(body.current)body.current.scrollTop=0},[page]);
 function turn(d){
  const destination=pages[page+d];
  if(!destination){if(d<0&&canPrev)previous();if(d>0&&canNext)next();return}
  const v=verses[destination[0]].verse;
  setAnchor(v);setMoved(true);onTurn(v);
 }
 function line(v,measure){
  const selected=!moved&&highlight&&v.verse>=highlight&&v.verse<=(end||highlight);
  const opening=v.verse===1?'':undefined;
  const content=<><sup>{v.verse}</sup><span>{v.text}</span></>;
  return measure?<div data-opening={opening} className="folio-line" key={v.verse}>{content}</div>:
   <button type="button" data-opening={opening} key={v.verse} className={'folio-line'+(selected?' is-selected':'')+(heard===v.verse?' is-heard':'')}
     onClick={()=>focus(v)}>{content}</button>;
 }
 return <section className="folio" aria-label={label}
  style={{'--leaf-size':fontSize+'rem'}}
  onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();turn(e.key==='ArrowLeft'?-1:1)}}}>
  <div className="folio-space">
   <div className="folio-measure" ref={measuring} aria-hidden="true">{verses.map(v=>line(v,true))}</div>
   <div ref={body} className="folio-copy"
    onTouchStart={e=>{finger.current=e.touches.length===1?e.touches[0]:null}}
    onTouchCancel={()=>{finger.current=null}}
    onTouchEnd={e=>{
     const start=finger.current;finger.current=null;
     if(!start||!e.changedTouches.length)return;
     const dx=start.clientX-e.changedTouches[0].clientX;
     const dy=start.clientY-e.changedTouches[0].clientY;
     if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.6)turn(dx>0?1:-1);
    }}>
    <div className="folio-leaf" key={page}>{pages[page]?.map(i=>line(verses[i],false))}</div>
   </div>
  </div>
  <nav className="folio-turn" aria-label="Page navigation">
   <button type="button" aria-label={page?'Previous page':'Previous chapter'} disabled={!page&&!canPrev} onClick={()=>turn(-1)}>←</button>
   <div aria-live="polite">
    {!last?<span>Page {page+1} of {pages.length}</span>:
     read?<div className="folio-saved">
      <button type="button" className="folio-mark" onClick={showProgress}>✓ View progress</button>
      <button type="button" onClick={undo}>Undo</button>
     </div>:<button type="button" className="folio-mark" onClick={mark}>Mark as read</button>}
   </div>
   <button type="button" aria-label={last?'Next chapter':'Next page'} disabled={!pages.length||(last&&!canNext)} onClick={()=>turn(1)}>→</button>
  </nav>
 </section>;
}
