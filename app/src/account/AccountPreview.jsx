import { BrandFlame } from '../shared/brand/BrandLogo.jsx';
import {useEffect,useState,useRef} from 'react';
import {db,remember,logout,result,family,saveAccount,saveProfile,learning,writeProgress} from './client';
import {openProfile,closeProfile} from './learnerStorage';
import {FamilyContext} from './FamilyContext';
import {Portrait,ageText,portraitFile} from './Portrait';
import {dropInvitation,invitation,memberHere,memberIn,memberOut} from './member.js';
import {createOwnerPasskeyClient,passkeyProblem,passkeySupported} from '../features/live/ownerPasskeyClient.js';
import {LIVE_MOCK_PREVIEW_BUILD} from '../features/live/liveRoute.js';
import HowItWorks from './HowItWorks.jsx';
import './account.css';

function Brand(){
 return <div className="jf-brand"><BrandFlame />Jeremiah</div>;
}
function Login({busy,run,guest,clear,invited,start,how}){
 const [create,setCreate]=useState(start);
 const [show,setShow]=useState(false);
 const [message,setMessage]=useState('');
 const [email,setEmail]=useState('');
 function toggle(){clear();setMessage('');setCreate(!create);setShow(false);}
 function submit(e){
  e.preventDefault();
  const form=new FormData(e.currentTarget);
  const password=form.get('password');
  setMessage('');
  if(create&&password!==form.get('confirm')){setMessage('Those passwords don’t match.');return;}
  run(async()=>{
   remember(form.has('stay'));
   const credentials={email:email.trim(),password};
   const data=await result(create?db.auth.signUp(credentials):db.auth.signInWithPassword(credentials));
   if(!data.session){
    setCreate(false);setShow(false);
    setMessage('Check your email to confirm your account, then come back here to sign in.');
   }
  },create?'Check your email and password and try again.':'Check your email and password or try again in a moment.');
 }
 return <>
  <h1>{invited?'You’re invited':create?'Create an account':'Welcome back'}</h1>
  <p>{invited?create?'Make your account, and Jeremiah is ready to talk with you.':'Sign in, and Jeremiah is ready to talk with you.':create?'One account for everyone in your family.':'Sign in to pick up where you left off.'}</p>
  <form key={String(create)} onSubmit={submit}>
   <label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" required/></label>
   <label htmlFor="jf-pw">Password</label>
   <div className="jf-pass"><input id="jf-pw" name="password" type={show?'text':'password'} minLength={create?8:1} required autoComplete={create?'new-password':'current-password'} placeholder={create?'At least 8 characters':'Your password'}/>
    <button type="button" aria-label={show?'Hide password':'Show password'} onClick={()=>setShow(!show)}>{show?'Hide':'Show'}</button>
   </div>
   {create&&<label>Confirm password<input type="password" name="confirm" autoComplete="new-password" required/></label>}
   <label className="jf-check"><input type="checkbox" name="stay" defaultChecked/>Stay signed in on this device</label>
   {message&&<p role="status">{message}</p>}
   <button className="jf-hot" disabled={busy}>{busy?'Please wait…':create?'Create account':'Sign in'} <span aria-hidden="true">→</span></button>
  </form>
  <button className="jf-line" disabled={busy} onClick={toggle}>{create?'Already have an account? Sign in':'Create a new account'}</button>
  <div className="jf-or">or</div>
  {!LIVE_MOCK_PREVIEW_BUILD&&<button className="jf-link" disabled={busy} onClick={guest}>Continue as guest</button>}
  <button className="jf-link" disabled={busy} onClick={how}>See how it works</button>
  {LIVE_MOCK_PREVIEW_BUILD&&!invited&&passkeySupported()&&<OwnerDoor/>}
 </>;
}
// The owner on a device that doesn't know him yet.
function OwnerDoor(){
 const [note,setNote]=useState('');
 async function open(){setNote('');try{await createOwnerPasskeyClient().verify();window.location.assign('/?guest=1');}catch(e){setNote(passkeyProblem(e));}}
 return <><button type="button" className="jf-link" onClick={open}>I’m the owner. Use my passkey</button>{note&&<p role="alert">{note}</p>}</>;
}
// The last step of an invitation, once they're signed in.
function Join({user,busy,join,leave}){
 return <><h1>Talk with Jeremiah</h1><p>You’re signed in as {user.email}.</p>
  <form onSubmit={e=>{e.preventDefault();join();}}>
   <p className="jf-know">When you talk with Jeremiah, your voice goes to OpenAI, the service that runs the call. This app doesn’t keep a recording. He teaches from the Bible, and he can still make a mistake, so check what he says.</p>
   <label className="jf-check"><input type="checkbox" required/>I’m 18 or older</label>
   <button className="jf-hot" disabled={busy}>{busy?'One moment…':'Accept the invitation'}</button>
  </form>
  <button className="jf-link" disabled={busy} onClick={leave}>Use a different account</button></>;
}
function Edit({person,index,back,save,busy,suggest='',first=false}){
 const [name,setName]=useState(person?.name||suggest);
 const [photo,setPhoto]=useState(person?.profile_image_url||null);
 const [processing,setProcessing]=useState(false);
 const [error,setError]=useState('');
 async function pick(e){
  const file=e.target.files[0];if(!file)return;
  e.target.value='';setProcessing(true);setError('');
  try{setPhoto(await portraitFile(file));}
  catch{setError('Choose a JPG, PNG or WebP photo up to 12 MB.');}
  finally{setProcessing(false);}
 }
 const today=new Date();
 const max=new Date(today.getTime()-today.getTimezoneOffset()*60000).toISOString().slice(0,10);
 return <><h1>{person?'Edit profile':first?'Create your profile':'Add a profile'}</h1>
  <form onSubmit={e=>{e.preventDefault();save({name:name.trim(),date_of_birth:e.currentTarget.elements.birthday.value||null,profile_image_url:photo});}}>
   <div className="jf-picture"><Portrait person={{name,profile_image_url:photo}} index={index}/>
    <label className="jf-photo">{processing?'Preparing…':photo?'Change photo':'Add photo'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={processing||busy} onChange={pick}/></label>
    {photo&&<button type="button" className="jf-link" disabled={processing||busy} onClick={()=>setPhoto(null)}>Remove photo</button>}
   </div>
   {error&&<p role="alert">{error}</p>}
   <label>First name or nickname<input value={name} required maxLength={50} onChange={e=>setName(e.target.value)}/></label>
   <label>Birthday <small>Optional</small><input name="birthday" type="date" max={max} defaultValue={person?.date_of_birth||''}/></label>
   <button className="jf-hot" disabled={processing||busy||!name.trim()}>Save profile</button>
   {!first&&<button type="button" className="jf-link" onClick={back} disabled={busy}>Cancel</button>}
  </form></>;
}
function NewPassword({busy,change}){
 const [note,setNote]=useState('');
 return <form onChange={()=>setNote('')} onSubmit={e=>{
  e.preventDefault();const form=e.currentTarget,f=new FormData(form),next=f.get('password');
  if(next!==f.get('again')){setNote('The two passwords don’t match.');return;}
  change(next,()=>{form.reset();setNote('Your password is changed.');});
 }}>
  <h2>Change your password</h2>
  <label>New password<input name="password" type="password" minLength={8} required autoComplete="new-password" placeholder="At least 8 characters"/></label>
  <label>New password again<input name="again" type="password" minLength={8} required autoComplete="new-password"/></label>
  {note&&<p role="status">{note}</p>}
  <button className="jf-line" disabled={busy}>Change password</button>
 </form>;
}
function Settings({user,account,busy,save,change,back,leave}){
 const [saved,setSaved]=useState(false);
 return <>
  <h1>Account settings</h1><p>{user.email}</p>
  <form onChange={()=>setSaved(false)} onSubmit={e=>{
   e.preventDefault();const fields=new FormData(e.currentTarget);
   save({name:fields.get('name').trim(),family_name:fields.get('family').trim(),billing_email:fields.get('billing').trim()||null},()=>setSaved(true));
  }}>
   <label>Your name<input name="name" maxLength={80} defaultValue={account?.name||''}/></label>
   <label>Family name<input name="family" maxLength={80} defaultValue={account?.family_name||''}/></label>
   <div className="jf-plan"><small>Membership</small>
    <strong>{account?.plan_name||'Free'}</strong>
    <p>{account?.renewal_note||'No renewal scheduled.'}</p>
    <label>Billing email <small>Optional</small><input type="email" name="billing" defaultValue={account?.billing_email||''}/></label>
    <p>Payments and plan changes are unavailable in this preview.</p>
   </div>
   {saved&&<p role="status">Account saved.</p>}
   <button className="jf-hot" disabled={busy}>Save changes</button>
  </form>
  <NewPassword busy={busy} change={change}/>
  <button className="jf-line" disabled={busy} onClick={back}>Back to profiles</button>
  <button className="jf-link" disabled={busy} onClick={leave}>Sign out</button>
 </>;
}

export default function AccountPreview({children}){
 const [user,setUser]=useState(null),[details,setDetails]=useState(null);
 const [page,setPage]=useState('loading'),[edit,setEdit]=useState(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[invited,setInvited]=useState(()=>Boolean(invitation())),[suggest,setSuggest]=useState('');
 // How it works comes first: from its own link for anyone, or from an invitation for someone new.
 const [how,setHow]=useState(()=>location.hash==='#how-it-works'?'asked':invitation()?'first':''),[start,setStart]=useState(()=>Boolean(invitation()));
 function leaveHow(create){
  if(location.hash==='#how-it-works')window.history.replaceState(null,'',location.pathname+location.search);
  setStart(create);setHow('');window.scrollTo(0,0);
 }
 const [active,setActive]=useState(null),[status,setStatus]=useState('Ready');
 const sync=useRef(null),version=useRef(0),uid=useRef(null);
 function welcome(guest,data){
  setInvited(false);setSuggest(guest&&!data.profiles.length?guest.name:'');
  setPage(data.profiles.length?'picker':'edit');
 }
 function join(){
  run(async v=>{
   try{const guest=await memberIn({code:invitation(),adult:true});if(v===version.current)welcome(guest,details);}
   catch(e){
    if(v!==version.current)return;
    if(e.reason==='invitation'||e.reason==='full'){dropInvitation();welcome(null,details);}
    setError(e.message);
   }
  });
 }
 const account=details?.account,profiles=details?.profiles||[];
 const clear=()=>setError('');
 function go(to){clear();setPage(to);window.scrollTo(0,0);}
 useEffect(()=>{
  let mounted=true;
  const {data:{subscription}}=db.auth.onAuthStateChange((event,session)=>{
   if(!mounted)return;
   const id=session?.user?.id||null;
   if(id===uid.current&&event!=='INITIAL_SESSION')return;
   const current=++version.current;
   uid.current=id;sync.current=null;closeProfile();
   setDetails(null);setActive(null);setEdit(null);setUser(null);setBusy(false);setError('');
   if(!id){setPage('login');return;}
   setPage('loading');
   // Wait until the Auth callback releases its lock before querying PostgREST.
   setTimeout(async()=>{
    if(!mounted||current!==version.current)return;
    try{
     const {user:verified}=await result(db.auth.getUser());
     if(!verified||verified.id!==id)throw Error();
     const data=await family(verified);
     // Someone who joined before, or the owner's own account, is let straight in, on this device or a new one. An
     // invitation that is still waiting needs its last step.
     let guest=null;
     guest=await memberIn().catch(()=>null);
     if(mounted&&current===version.current){
      setUser(verified);setDetails(data);
      if(!guest&&invitation())setPage('join');
      else welcome(guest,data);
     }
    }catch{if(mounted&&current===version.current)setPage('retry');}
   },0);
  });
  function warn(e){if(sync.current?.busy()){e.preventDefault();e.returnValue='';}}
  function flush(){if(document.hidden)sync.current?.flush();}
  window.addEventListener('beforeunload',warn);
  document.addEventListener('visibilitychange',flush);
  return ()=>{mounted=false;subscription.unsubscribe();window.removeEventListener('beforeunload',warn);document.removeEventListener('visibilitychange',flush);};
 },[]);
 async function run(fn,fallback){
  if(busy)return;
  const v=version.current;setBusy(true);clear();
  try{await fn(v);}
  catch(e){if(v===version.current)setError(e.code==='weak_password'?'Choose a stronger password.':e.status===429?'Too many attempts. Please wait a few minutes.':fallback);}
  finally{if(v===version.current)setBusy(false);}
 }
 async function enter(p,v){
  const row=await learning(p);
  if(v!==version.current)return;
  sync.current=openProfile(row,(data,rev)=>writeProgress(p,data,rev),setStatus);
  setStatus('Ready');setEdit(null);setActive(p);go('app');
 }
 function choose(p){
  run(async v=>{
   await enter(p,v);
  },'Could not open this profile. Please try again.');
 }
 function changePassword(password,done){
  run(async()=>{await result(db.auth.updateUser({password}));done();},'That didn’t change. Pick a password you haven’t used here, or sign out and in again first.');
 }
 function switchProfile(){
  if(sync.current?.busy()){sync.current.flush();return;}
  closeProfile();sync.current=null;setActive(null);
  window.history.replaceState(null,'',location.pathname+location.search);
  go('picker');
 }
 async function leave(guest=false){
  setBusy(true);
  try{if(!guest||memberHere())await memberOut();if(guest)dropInvitation();await logout();}finally{location.replace(guest?'/?guest=1':'/?account=1');}
 }
 function savePerson(values){
  run(async v=>{
   const owner=account||await saveAccount(user,null,{});
   if(v!==version.current)return;
   setDetails({...details,account:owner});
   const p=await saveProfile(user,owner,edit,values);
   if(v!==version.current)return;
   setDetails({account:owner,profiles:edit?profiles.map(x=>x.id===p.id?p:x):[...profiles,p]});
   // Their first profile opens the app; there is nobody else to pick yet.
   if(!edit&&!profiles.length)try{await enter(p,v);return;}catch{/* the picker still has it */}
   go('picker');
  },'Your profile could not be saved. Try again.');
 }
 function update(values,done){
  run(async v=>{
   const next=await saveAccount(user,account,values);
   if(v!==version.current)return;
   setDetails({...details,account:next});done();
  },'Account changes could not be saved.');
 }
 if(page==='app'&&active)return <FamilyContext.Provider value={{active,status,switchProfile,retry:()=>sync.current?.flush()}}>
  {children}
  {status.startsWith('Unsaved')&&<button className="jf-retry" onClick={()=>sync.current?.flush()}>{status} · Retry</button>}
 </FamilyContext.Provider>;
 const managing=page==='manage';
 if(how==='asked'||(how==='first'&&page==='login'))return <HowItWorks invited={invited} onStart={()=>leaveHow(true)} onSignIn={()=>leaveHow(false)}/>;
 return <main className="jf"><div className="jf-wrap">
  <Brand/>
  {page==='login'&&<div className="jf-motto">
     <blockquote>“His word was in mine heart as a <em>burning fire</em> shut up in my bones”</blockquote>
     <p>Jeremiah 20:9 · KJV</p>
    </div>}
  <section className="jf-card">
   {page==='loading'&&<p role="status">Opening Jeremiah…</p>}
   {page==='retry'&&<><h1>Couldn’t load profiles</h1><button className="jf-hot" onClick={()=>location.reload()}>Try again</button><button className="jf-link" onClick={()=>leave()}>Sign out</button></>}
   {page==='login'&&<Login busy={busy} run={run} guest={()=>{dropInvitation();location.replace('/?guest=1');}} clear={clear} invited={invited} start={start} how={()=>setHow('asked')}/>}
   {page==='join'&&<Join user={user} busy={busy} join={join} leave={()=>leave()}/>}
   {(page==='picker'||managing)&&<>
    <h1>{managing?'Manage profiles':'Who’s studying today?'}</h1>
    <p>{managing?'Choose a profile to edit.':profiles.length?'Each learner has their own progress.':'Add your first learner to get started.'}</p>
    <div className="jf-grid">
     {profiles.map((p,i)=><button key={p.id} disabled={busy} onClick={()=>{if(managing){setEdit(p);go('edit');}else choose(p);}}>
      <Portrait person={p} index={i}/><strong>{p.name}</strong>
      <small>{managing?'Edit profile':ageText(p.date_of_birth)}</small>
     </button>)}
     <button disabled={busy} onClick={()=>{setEdit(null);go('edit');}}><span className="jf-add" aria-hidden="true">+</span><strong>Add profile</strong></button>
    </div>
    <button className="jf-line" disabled={busy} onClick={()=>go(managing?'picker':'manage')}>{managing?'Done':'Manage profiles'}</button>
    <button className="jf-link" disabled={busy} onClick={()=>go('settings')}>Account settings</button>
    <div className="jf-foot">{!LIVE_MOCK_PREVIEW_BUILD&&<button disabled={busy} onClick={()=>leave(true)}>Continue as guest</button>}<button disabled={busy} onClick={()=>leave()}>Sign out</button></div>
   </>}
   {page==='edit'&&<Edit first={!profiles.length} suggest={suggest} person={edit} index={edit?profiles.findIndex(p=>p.id===edit.id):profiles.length} busy={busy} save={savePerson} back={()=>go(edit?'manage':'picker')}/>}
   {page==='settings'&&<Settings user={user} account={account} save={update} change={changePassword} busy={busy} back={()=>go('picker')} leave={()=>leave()}/>}
   {error&&<p role="alert">{error}</p>}
  </section>
 </div></main>;
}
