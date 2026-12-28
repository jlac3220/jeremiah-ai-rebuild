// Browser side of the password-free owner passkey (#81 7391842487).
// Talks only to /api/jeremiah/live-voice?action=passkey-* on this site. Uses the device's
// own passkey (Face ID, Touch ID or device PIN); no password, nothing stored
// by this page. The server sets an HttpOnly cookie this script cannot read.
const ENDPOINT='/api/jeremiah/live-voice';
const toBuf=s=>{const b=atob(s.replace(/-/g,'+').replace(/_/g,'/'));const u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u.buffer;};
const toB64u=buf=>{const u=new Uint8Array(buf);let s='';for(const x of u)s+=String.fromCharCode(x);return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');};

export const passkeySupported=()=>typeof window!=='undefined'&&Boolean(window.PublicKeyCredential&&navigator.credentials?.create);

// Why a passkey check failed, in plain words. A passkey belongs to one web
// address, so a new link has none until the owner sets it up there.
export function passkeyProblem(e){
 if(e?.reason==='not-enrolled')return 'Your passkey isn’t set up for this web address yet.';
 if(e?.reason==='unknown-credential'||e?.reason==='sign-count'||e?.reason==='signature')return 'That passkey isn’t the one set up for this web address.';
 if(e?.name==='NotAllowedError')return 'The passkey check was canceled or timed out. Try again.';
 return 'Passkey check didn’t finish'+(e?.reason&&e.reason!=='failed'?` (${e.reason})`:'')+'. Try again.';
}

// This is the owner's own device: ask for his passkey here, and a sign-in everywhere else.
// Only decides what to show; the server checks every time.
const OWNER_DEVICE='jeremiah.owner.device';
export function ownerHere(yes){try{if(yes)localStorage.setItem(OWNER_DEVICE,'true');return localStorage.getItem(OWNER_DEVICE)==='true';}catch{return false;}}

export function createOwnerPasskeyClient({fetchImpl=(...a)=>fetch(...a),credentials=()=>navigator.credentials}={}){
 async function post(action,body){
  const r=await fetchImpl(ENDPOINT+'?action=passkey-'+action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})});
  let j={};try{j=await r.json();}catch{/* non-JSON */}
  if(!r.ok||j.ok===false)throw Object.assign(new Error(j.reason||'failed'),{reason:j.reason||'failed'});
  return j;
 }
 return Object.freeze({
  async status(){const r=await fetchImpl(ENDPOINT+'?action=passkey-status',{method:'GET',credentials:'same-origin'});if(r.status!==200)return {available:false};try{return await r.json();}catch{return {available:false};}},
  async enroll(){
   const {publicKey:p}=await post('register-options');
   const c=await credentials().create({publicKey:{...p,challenge:toBuf(p.challenge),user:{...p.user,id:toBuf(p.user.id)}}});
   return post('register',{credential:{type:c.type,id:c.id,rawId:toB64u(c.rawId),response:{clientDataJSON:toB64u(c.response.clientDataJSON),attestationObject:toB64u(c.response.attestationObject)}}});
  },
  async verify(){
   const {publicKey:p}=await post('login-options');
   const c=await credentials().get({publicKey:{...p,challenge:toBuf(p.challenge),allowCredentials:(p.allowCredentials||[]).map(a=>({...a,id:toBuf(a.id)}))}});
   const done=await post('login',{credential:{type:c.type,id:c.id,rawId:toB64u(c.rawId),response:{clientDataJSON:toB64u(c.response.clientDataJSON),authenticatorData:toB64u(c.response.authenticatorData),signature:toB64u(c.response.signature)}}});
   ownerHere(true);return done;
  },
 });
}
