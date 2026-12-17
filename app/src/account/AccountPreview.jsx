import {useState,useEffect,useRef} from 'react';
import {openProfile} from './learnerStorage.js';
import './account.css';

// Public client configuration only. This trial keeps the session in memory.
const origin='https://jogycozrhylfzpwcoeed.supabase.co';
const apikey='sb_publishable_aGrwoKPUYvRetC4XF2mwMg_KGiGz3qe';
async function request(path, token, body, method=body?'POST':'GET'){
 const headers={apikey,'Content-Type':'application/json'};
 if(token)headers.Authorization='Bearer '+token;
 if(path.startsWith('/rest/')&&body)headers.Prefer='return=representation';
 const res=await fetch(origin+path,{method,headers,body:body?JSON.stringify(body):undefined,
  cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!res.ok)throw Error(String(res.status));
 return res.status===204?null:res.json();
}
export default function AccountPreview({children}){
 const [profiles,setProfiles]=useState(null);
 const [active,setActive]=useState(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [status,setStatus]=useState('Ready');
 const session=useRef(null),sync=useRef(null);
 useEffect(()=>{
  function warn(e){if(sync.current?.busy()){e.preventDefault();e.returnValue='';}}
  function flush(){if(document.hidden)sync.current?.flush();}
  window.addEventListener('beforeunload',warn);
  document.addEventListener('visibilitychange',flush);
  return ()=>{window.removeEventListener('beforeunload',warn);document.removeEventListener('visibilitychange',flush);};
 },[]);
 async function access(){
  if(Date.now()>session.current.expires_at*1000-60000){
   session.current=await request('/auth/v1/token?grant_type=refresh_token',null,{refresh_token:session.current.refresh_token});
  }
  return session.current.access_token;
 }
 async function signIn(e){
  e.preventDefault();
  if(busy)return;
  setBusy(true);setError('');
  const form=e.currentTarget;
  const data=new FormData(form);
  form.elements.password.value='';
  try{
   session.current=await request('/auth/v1/token?grant_type=password',null,
    {email:data.get('email').trim(),password:data.get('password')});
   const rows=await request('/rest/v1/profiles?select=id,name&user_id=eq.'+encodeURIComponent(session.current.user.id)+'&order=name',await access());
   setProfiles(rows);
  }catch(err){
   setError(session.current?'Could not load profiles. Sign out and retry.':err.message==='400'?'Check your email and password.':'Sign-in unavailable. Please try again.');
  }finally{setBusy(false);}
 }
 async function choose(profile){
  if(busy)return;
  setBusy(true);setError('');
  const table='/rest/v1/jeremiah_learning_v1';
  const filter='?profile_id=eq.'+encodeURIComponent(profile.id);
  try{
   const [row]=await request(table+filter+'&select=progress,revision',await access());
   sync.current=openProfile(row,async(progress,rev)=>{
    const rows=rev
     ?await request(table+filter+'&revision=eq.'+rev+'&select=revision',await access(),{progress,revision:rev+1},'PATCH')
     :await request(table+'?select=revision',await access(),{profile_id:profile.id,progress});
    return rows[0]?.revision;
   },setStatus);
   setActive(profile);
  }catch{setError('Could not load saved progress. Try again.');}
  finally{setBusy(false);}
 }
 async function leave(guest=false){
  if(sync.current?.busy()&&!window.confirm('Some progress is unsaved. Leave and lose those changes?'))return;
  setBusy(true);
  if(session.current){
   try{await request('/auth/v1/logout?scope=local',session.current.access_token,null,'POST');}
   catch{ /* Reload still removes in-memory credentials. */ }
  }
  sync.current=null;session.current=null;
  window.location.replace(guest?'/':'/?account=1');
 }
 if(active)return <>
  <div className="ja-session"><span>{active.name}</span><small role="status">{status}</small>
   {status.startsWith('Unsaved')&&<button onClick={()=>sync.current.flush()}>Retry</button>}
   <button disabled={busy} onClick={()=>leave()}>Sign out</button></div>
  {children}
 </>;
 return <main className="ja-entry"><section>
  <img src="/brand/jeremiah-flame.png" width="46" alt=""/>
  <p className="ja-brand">JEREMIAH</p>
  <h1>{profiles?'Who’s studying today?':'Welcome back'}</h1>
  {!profiles&&!session.current&&<form onSubmit={signIn}>
   <p>Use your original account. This preview signs you out when you reload.</p>
   <label>Email<input name="email" type="email" autoComplete="username" required/></label>
   <label>Password<input name="password" type="password" autoComplete="current-password" required/></label>
   <button disabled={busy}>{busy?'Signing in…':'Sign in'}</button>
  </form>}
  {profiles&&<><p>{profiles.length?'Choose a profile to save lesson milestones and Scripture practice. Your old test scores stay separate.':'This account has no family profiles yet.'}</p>
   {profiles.map(p=><button key={p.id} disabled={busy} onClick={()=>choose(p)}>{p.name}</button>)}</>}
  {error&&<p role="alert">{error}</p>}
  {session.current&&<button className="ja-link" disabled={busy} onClick={()=>leave()}>Sign out</button>}
  <button className="ja-link" disabled={busy} onClick={()=>leave(true)}>Continue as guest</button>
 </section></main>;
}
