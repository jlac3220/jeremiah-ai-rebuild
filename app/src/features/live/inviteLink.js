// The preview sits behind Vercel's own login. A Shareable Link, made by the owner in
// Vercel, lets a person past it; this reads its pass, only from a link to this address.
export function vercelPass(link,host){
 try{const u=new URL(String(link).trim());return u.protocol==='https:'&&u.host===host?u.searchParams.get('_vercel_share')||'':'';}catch{return '';}
}
// The code rides after the #, which browsers never send to a server.
export const inviteLink=(origin,code,pass='')=>`${origin}/${pass?'?_vercel_share='+encodeURIComponent(pass):''}#join=${code}`;
// The text he sends, ready to paste into a message.
export const inviteText=(name,minutes,link)=>`Hi ${name}! I’d like you to try Jeremiah, a Bible study app I’m building. You can talk with him out loud, and he’ll teach you from the Bible.

Open this link to make your account:
${link}

Then go to Profile, choose Jeremiah Live, and tap the flame. You have ${minutes} minutes a month. The link is just for you, so please don’t share it.`;
