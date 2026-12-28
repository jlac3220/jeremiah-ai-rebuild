// Someone the owner invited (server/members.mjs), on their own device.
const HERE='jeremiah.member.v1',INVITE='jeremiah.invite.v1';
const box=()=>{try{return window.localStorage;}catch{return null;}};
export const memberHere=()=>box()?.getItem(HERE)==='1';
export const invitation=()=>box()?.getItem(INVITE)||'';
export const dropInvitation=()=>box()?.removeItem(INVITE);
// An invitation link ends in #join=…. Keep the code while they make an account, and take
// it out of the address so it isn't shared by accident.
export function takeInvitation(){
 const m=/^#join=([\w-]{20,60})$/.exec(window.location.hash);if(!m)return;
 try{box()?.setItem(INVITE,m[1]);}catch{/* the page still opens */}
 window.history.replaceState(null,'',window.location.pathname+window.location.search);
}
export const MEMBER_WHY=Object.freeze({
 'sign-in':'Your sign-in ran out. Sign in again.',
 'not-invited':'This account hasn’t been invited to Jeremiah Live yet.',
 invitation:'This invitation has already been used, or it ran out. Ask for a new link.',
 full:'Jeremiah Live is full right now. Ask the person who invited you.',
 busy:'A lot of people are signing in. Try again in a few minutes.',
});
const send=(action,body)=>fetch('/api/jeremiah/live-voice?action='+action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
// Trades their account sign-in for this server's own. Resolves to {name,minutes}.
export async function memberIn({code='',adult=false}={}){
 const {db}=await import('./client.js'),{data}=await db.auth.getSession(),token=data?.session?.access_token;
 const fail=reason=>{throw Object.assign(new Error(MEMBER_WHY[reason]||'That didn’t work. Check your connection and try again.'),{reason});};
 if(!token)fail('sign-in');
 let r;try{r=await send('members-in',{token,...(code?{code,adult}:{})});}catch{fail('network');}
 const j=await r.json().catch(()=>({}));
 if(!r.ok||!j.ok)fail(j.reason||'network');
 try{box()?.setItem(HERE,'1');}catch{/* they sign in again next time */}
 dropInvitation();return j.member;
}
export async function memberOut(){box()?.removeItem(HERE);await send('members-out',{}).catch(()=>{});}
