import {useEffect,useState} from 'react';
import {copyText} from '../ask-jeremiah/copyText.js';
import {SCENES,shareCard} from './shareCard.js';
import {shareText} from './sermonShare.js';
import './ShareSermon.css';
// He sees exactly what will be sent before he sends it.
export default function ShareSermon({share}){
 const [open,setOpen]=useState(false),[scene,setScene]=useState('heavens'),[card,setCard]=useState(null),[copied,setCopied]=useState(false),[bad,setBad]=useState(false);
 const key=JSON.stringify(share);
 useEffect(()=>{
  if(!open)return undefined;let on=true,url='';
  shareCard(JSON.parse(key),scene).then(file=>{if(!on)return;url=URL.createObjectURL(file);setBad(false);setCard({file,url});}).catch(()=>{if(on)setBad(true);});
  return()=>{on=false;if(url)URL.revokeObjectURL(url);};
 },[open,scene,key]);
 if(!open)return <button type="button" className="ex-pick sh-open" onClick={()=>setOpen(true)}>Share it</button>;
 const can=card&&navigator.canShare?.({files:[card.file]}),notes=share.sections.length>0;
 const send=()=>{navigator.share({files:[card.file],...(share.link&&{text:`${share.title}${share.person?`, ${share.person}`:''}\n${share.link}`})}).catch(()=>{});};
 return <section className="sh" aria-label="Share this message">
  <div className="sh-scenes" role="group" aria-label="Picture">{SCENES.map(([id,name])=><button type="button" key={id} aria-pressed={scene===id} aria-label={name} onClick={()=>setScene(id)}><img src={`/images/discovery/${id}.webp`} alt=""/></button>)}</div>
  {bad?<p className="nt-problem" role="alert">The picture didn’t load. Check your connection and tap a picture above.</p>:card?<img className="sh-card" src={card.url} alt={`${share.title}${share.person?`, ${share.person}`:''}${notes?'. With notes.':''}`}/>:<p role="status">Making the picture…</p>}
  {card&&share.link&&<p>The link is in the picture. They can hold a finger on the code to open it, or scan it with a camera.</p>}
  {!notes&&<p>This one has no notes yet. Get its points first and they’ll go on the picture.</p>}
  {can?<button type="button" className="nt-gold" onClick={send}>Send the picture and link</button>:card&&<a className="nt-gold sh-save" href={card.url} download={card.file.name}>Save the picture</a>}
  <div className="ac-row"><button type="button" onClick={async()=>{if(await copyText(shareText(share))){setCopied(true);setTimeout(()=>setCopied(false),1800);}}}>{copied?'Copied':notes?'Copy the notes as words':'Copy the words and link'}</button><button type="button" onClick={()=>setOpen(false)}>Close</button></div>
 </section>;
}
