// The preview sits behind Vercel's own login. A Shareable Link, made by the owner in
// Vercel, lets a person past it; this reads its pass, only from a link to this address.
export function vercelPass(link,host){
 try{const u=new URL(String(link).trim());return u.protocol==='https:'&&u.host===host?u.searchParams.get('_vercel_share')||'':'';}catch{return '';}
}
// The code rides after the #, which browsers never send to a server.
export const inviteLink=(origin,code,pass='')=>`${origin}/${pass?'?_vercel_share='+encodeURIComponent(pass):''}#join=${code}`;
// The text he sends, ready to paste into a message (owner, Dec 29 2026: "more
// Apostolic/Pentecostal"). One for people who know the language, one for people who don't.
const PROMISE='“For the promise is unto you, and to your children, and to all that are afar off, even as many as the Lord our God shall call.”\nActs 2:39';
const steps=minutes=>`You have ${minutes} minutes a month with him. Tap the picture below to hear him and see how it works. It’s just for you.`;
// A phone turns the link into a picture card only when it comes last (owner, Dec 31 2026:
// "Is there any way to send the pic and link in one ?"). The card is in index.html.
export const splitLink=(text,link)=>{const t=String(text).trimEnd();return t.endsWith(link)?{text:t.slice(0,-link.length).trimEnd(),url:link}:{text:t};};
export const INVITE_WORDS=Object.freeze([['church','Church family'],['new','Someone new']]);
export const inviteText=(name,minutes,link,to='church')=>to==='new'?`🔥 Hi ${name}! You’re invited.

I’m building a Bible study app called Jeremiah, and I’d love for you to try it. You can talk with him out loud, ask him anything, and he’ll open the Bible with you.

${PROMISE}

${steps(minutes)}

I’m praying for you!

${link}`:`🔥 Praise the Lord, ${name}!

You’re invited to sit down with Jeremiah, the Apostolic Bible study app I’m building. Talk with him out loud, and he’ll open the Word with you: one God, the new birth, and the apostles’ doctrine.

${PROMISE}

${steps(minutes)}

God bless you!

${link}`;
// The page anyone can look at, with no invitation in it.
// One message's complete notes, for anyone he sends it to.
export const notesLink=(origin,id,pass='')=>`${origin}/api/jeremiah/live-voice?action=notes&v=2&id=${id}${pass?'&_vercel_share='+encodeURIComponent(pass):''}`;
export const howLink=(origin,pass='')=>`${origin}/${pass?'?_vercel_share='+encodeURIComponent(pass):''}#how-it-works`;
