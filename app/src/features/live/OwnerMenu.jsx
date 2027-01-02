import {useEffect,useState} from 'react';
import {listBasicAnswers} from '../../services/askJeremiah.js';
import {OWNER_TOOLS} from './ownerTools.js';
import {checkFollows} from '../extract/extractJob.js';
import ToolWait from './ToolWait.jsx';

// The Admin side of the owner's Profile (owner, Dec 31 2026: "that profile being a good
// admin page"): what's new at a glance, then his tools in groups.
const ask=action=>fetch('/api/jeremiah/live-voice?action='+action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}'}).then(r=>r.ok?r.json():null);
export default function OwnerMenu({model,failed}){
 const [n,setN]=useState({});
 useEffect(()=>{
  if(!model)return undefined;let on=true;const tell=x=>{if(on)setN(o=>({...o,...x}));};
  ask('talk-feedback-list').then(j=>{if(j?.items)tell({feedback:j.items.length});}).catch(()=>{});
  ask('members-list').then(j=>{if(j?.people)tell({people:j.people.length,waiting:j.waiting?.length||0});}).catch(()=>{});
  listBasicAnswers().then(r=>{const a=r.answers||[];if(a.length)tell({done:a.filter(x=>x.status==='approved').length,all:a.length});}).catch(()=>{});
  checkFollows().then(l=>{const fresh=l.reduce((t,f)=>t+f.fresh.length,0);if(fresh)tell({fresh});}).catch(()=>{});
  return()=>{on=false;};
 },[model]);
 if(!model)return <div className="om-wait"><ToolWait failed={failed}/></div>;
 const top=[['#answerCheck/feedback',n.feedback,'Feedback'],['#people',n.people,n.waiting?`People, ${n.waiting} waiting`:'People invited'],['#answerCheck/basic',n.all?`${n.done}/${n.all}`:undefined,'Answers approved']];
 return <>
  <nav className="om-top" aria-label="At a glance">{top.map(([to,v,label])=><a key={to} href={to}><strong>{v??'–'}</strong><span>{label}</span></a>)}</nav>
  <div className="om-groups">{OWNER_TOOLS.map(([group,rows,fold])=>{const list=rows.map(([id,name,about,to])=>{const out=to?.startsWith('https');return <a key={id} className="om-row" href={to||'#answerCheck/'+id} {...(out?{target:'_blank',rel:'noreferrer'}:{})}><span><strong>{name}</strong><small>{id==='extract'&&n.fresh?`${n.fresh} new to look at`:about}</small></span><i aria-hidden="true">{out?'↗':'›'}</i></a>;});
   return fold?<details key={group} className="om-fold"><summary><span><strong>{group}</strong><small>{fold}</small></span></summary>{list}</details>:<section key={group} aria-label={group}><h2>{group}</h2>{list}</section>;})}
   <p className="om-model">Teaching model: {model}</p></div>
 </>;
}
