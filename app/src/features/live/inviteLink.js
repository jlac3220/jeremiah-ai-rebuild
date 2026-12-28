// The preview sits behind Vercel's own login. A Shareable Link, made by the owner in
// Vercel, lets a person past it; this reads its pass, only from a link to this address.
export function vercelPass(link,host){
 try{const u=new URL(String(link).trim());return u.protocol==='https:'&&u.host===host?u.searchParams.get('_vercel_share')||'':'';}catch{return '';}
}
// The code rides after the #, which browsers never send to a server.
export const inviteLink=(origin,code,pass='')=>`${origin}/${pass?'?_vercel_share='+encodeURIComponent(pass):''}#join=${code}`;
