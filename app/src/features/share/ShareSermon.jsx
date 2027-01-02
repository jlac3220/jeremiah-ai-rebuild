import {useEffect,useState} from 'react';
import {copyText} from '../ask-jeremiah/copyText.js';
import {ask} from '../extract/extractJob.js';
import {notesLink,vercelPass} from '../live/inviteLink.js';
import {SCENES,coverCard,shareCard} from './shareCard.js';
import {shareText} from './sermonShare.js';
import './ShareSermon.css';
// The same key his invitations use. On this device only.
const PASS='jeremiah.invite.pass.v1',savedPass=()=>{try{return localStorage.getItem(PASS)||'';}catch{return '';}};
// One link to tap (owner, Jan 2 2027: "people will just want to click"). It shows as a
// picture, and tapping it opens the complete notes, with the message to watch at the top.
export default function ShareSermon({share:given}){
 const [open,setOpen]=useState(false),[scene,setScene]=useState('heavens'),[copied,setCopied]=useState('');
 const [page,setPage]=useState({id:'',state:'',scene:''}),[pass,setPass]=useState(savedPass),[typed,setTyped]=useState(''),[tall,setTall]=useState(null),[cover,setCover]=useState('');
 const token=vercelPass(pass,window.location.host),full=given.full.length>0,ready=page.state==='on'&&page.scene===scene,url=page.id&&token?notesLink(window.location.origin,page.id,token):'';
 const body=JSON.stringify({title:given.title,person:given.person,place:given.place,date:given.date,link:given.link,outlines:given.full,scene});
 // Its own page, at a link nobody has until he sends it.
 useEffect(()=>{
  if(!open||!full||ready||['failed','off'].includes(page.state))return undefined;let on=true;
  coverCard(JSON.parse(body),scene).catch(()=>null).then(c=>{if(on&&c)setCover(c.url);return ask('share',{op:'put',...JSON.parse(body),...(c&&{pic:c.pic})});}).then(r=>{if(on)setPage({id:r.id,state:'on',scene});}).catch(()=>{if(on)setPage({id:'',state:'failed',scene});});
  return()=>{on=false;};
 },[open,full,ready,body,scene,page.state]);
 useEffect(()=>()=>{if(tall)URL.revokeObjectURL(tall.url);},[tall]);
 if(!open)return <button type="button" className="ex-pick sh-open" onClick={()=>{setPage({id:'',state:'',scene:''});setOpen(true);}}>Share it</button>;
 const share={...given,notes:url},phone=typeof navigator!=='undefined'&&Boolean(navigator.share);
 const copy=async(what,text)=>{if(await copyText(text)){setCopied(what);setTimeout(()=>setCopied(''),1800);}};
 const draw=()=>{void shareCard(share,scene).then(file=>setTall({file,url:URL.createObjectURL(file)})).catch(()=>{});};
 return <section className="sh" aria-label="Share this message">
  <div className="sh-scenes" role="group" aria-label="Picture">{SCENES.map(([id,name])=><button type="button" key={id} aria-pressed={scene===id} aria-label={name} onClick={()=>{setScene(id);setTall(null);setCover('');}}><img src={`/images/discovery/${id}.webp`} alt=""/></button>)}</div>
  {full&&<><p>This is about what they’ll see. One tap opens the complete notes, with the message to watch or hear at the top.</p>
  <div className="sh-bubble"><img src={cover||`/share/${scene}.jpg`} width="1080" height="1080" alt=""/><p><strong>{[share.title,share.person].filter(Boolean).join(' • ')}</strong></p></div></>}
  {!share.sections.length&&<p>This one has no notes yet. Get its points first, and one tap will open them. For now you can send the message itself.</p>}
  {!full&&share.link&&phone&&<button type="button" className="nt-gold" onClick={()=>{navigator.share({url:share.link}).catch(()=>{});}}>Send the message link</button>}
  {page.state==='failed'&&<p className="nt-problem" role="alert">I couldn’t make the link. Close this and tap Share it again.</p>}
  {page.state==='off'?<p role="status">Stopped. That link doesn’t open any more.</p>:<>
  {page.id&&!token&&<form className="pp-form" onSubmit={e=>{e.preventDefault();if(!vercelPass(typed,window.location.host))return;try{localStorage.setItem(PASS,typed.trim());}catch{/* works for now */}setPass(typed.trim());}}>
   <label>So others can open it, paste your Vercel shareable link<input type="url" value={typed} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="https://…?_vercel_share=…" onChange={e=>setTyped(e.target.value)}/><small>It’s the same one your invitations use. You only do this once on this phone.</small></label>
   <button className="nt-gold" disabled={!vercelPass(typed,window.location.host)}>Use this link</button></form>}
  {token&&full&&<button type="button" className="nt-gold" disabled={!ready} onClick={()=>{if(phone)navigator.share({url}).catch(()=>{});else void copy('link',url);}}>{!ready?'Making the link…':phone?'Send it':copied==='link'?'Copied':'Copy the link'}</button>}
  {token&&ready&&<><p>Wait for the picture to show in your message before you send.</p><div className="ac-row"><a href={url} target="_blank" rel="noreferrer">See what they’ll open</a>{phone&&<button type="button" onClick={()=>void copy('link',url)}>{copied==='link'?'Copied':'Copy the link'}</button>}</div></>}</>}
  <details className="nt-words" onToggle={e=>{if(e.currentTarget.open&&!tall)draw();}}><summary>A picture to post, or the words</summary>
   {tall?<><img className="sh-card" src={tall.url} alt={`${share.title}${share.sections.length?', with notes':''}`}/>{navigator.canShare?.({files:[tall.file]})?<button type="button" className="ex-pick" onClick={()=>{navigator.share({files:[tall.file]}).catch(()=>{});}}>Save or post the picture</button>:<a className="ex-pick sh-save" href={tall.url} download={tall.file.name}>Save the picture</a>}</>:<button type="button" className="ex-pick" onClick={draw}>Make the picture</button>}
   <div className="ac-row"><button type="button" onClick={()=>void copy('words',shareText(share))}>{copied==='words'?'Copied':'Copy it as words'}</button></div></details>
  {url&&page.state==='on'&&<p className="nt-care">Anyone who gets the link can read this page, and can reach your app’s sign-in page. <button type="button" className="lb-link" onClick={()=>{ask('share',{op:'stop',...JSON.parse(body)}).then(()=>setPage({id:'',state:'off',scene})).catch(()=>{});}}>Stop sharing it</button></p>}
  <div className="ac-row"><button type="button" onClick={()=>setOpen(false)}>Close</button></div>
 </section>;
}
