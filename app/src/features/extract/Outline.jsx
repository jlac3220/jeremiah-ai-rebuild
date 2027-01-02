import {useEffect,useState} from 'react';
import {getChapterVerses,loadBibleChapter} from '../../core/bible/bibleCatalog.js';
import {verseLink} from '../notes/sermonNotes.js';
import './Outline.css';
// A message as a preacher would have it in his Bible. The Scripture is printed from the
// app's own King James text, never from what the AI wrote.
function Verse({line,onRead}){
 const v=verseLink(line.ref),[said,setSaid]=useState(''),o=v?.open,k=o?`${o.book}|${o.chapter}|${o.verse}|${o.endVerse}`:'';
 useEffect(()=>{
  if(!k)return undefined;const [book,chapter,from,to]=k.split('|');let on=true;
  if(!Number(from))return undefined;
  loadBibleChapter('kjv',book,Number(chapter)).then(c=>{const all=getChapterVerses(c),last=Math.min(Number(to)||Number(from),Number(from)+4),t=all.filter(x=>Number(x.number??x.verse)>=Number(from)&&Number(x.number??x.verse)<=last).map(x=>x.text).join(' ');if(on)setSaid(t);}).catch(()=>{});
  return()=>{on=false;};
 },[k]);
 return <li className="ol-verse">{v&&onRead?<button type="button" onClick={()=>onRead(v)}>{v.reference}</button>:<b>{v?.reference||line.ref}</b>}{said&&<q>{said}</q>}{line.text&&<span>{line.text}</span>}</li>;
}
export default function Outline({list,onRead}){
 return list.map((o,n)=><section className="ol" key={n}>{o.where&&<p className="ol-where">{o.where[0].toUpperCase()+o.where.slice(1)}</p>}
  {o.text&&<p className="ol-text">Text: {(()=>{const v=verseLink(o.text);return v&&onRead?<button type="button" onClick={()=>onRead(v)}>{v.reference}</button>:o.text;})()}</p>}
  {o.thought&&<p className="ol-thought">{o.thought}</p>}
  {o.opening.length>0&&<ul>{o.opening.map((l,i)=><li key={i}>{l}</li>)}</ul>}
  {o.sections.map((s,i)=><div key={i}><h3><span>{i+1}</span>{s.heading}</h3><ul>{s.lines.map((l,k)=>l.kind==='verse'?<Verse key={k} line={l} onRead={onRead}/>:<li key={k} className={'ol-'+l.kind}>{l.kind==='story'&&<b>Story </b>}{l.text}{l.close&&<em> (Too close to their words. Say it fresh.)</em>}</li>)}</ul></div>)}
  {o.closing.length>0&&<><h3>Bring it home</h3><ul>{o.closing.map((l,i)=><li key={i}>{l}</li>)}</ul></>}
  {o.appeal&&<p className="ol-appeal">{o.appeal}</p>}</section>);
}
