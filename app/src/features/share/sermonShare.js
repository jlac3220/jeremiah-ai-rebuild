// "Make me a cool share for this with notes" (owner, Jan 2 2027). What goes on the picture:
// the message, who preached it, and our notes in our own words. Never the sermon's own words.
const WORDY=/\b(service|worship|online|live ?stream|sunday|monday|tuesday|wednesday|thursday|friday|saturday|mid-?week|bible study|season \d+|ep\.? ?\d+)\b/i;
const bare=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
// "Remember - Bro. Christian Johnson" -> Remember
export function shortTitle(title,person='',place=''){
 const who=bare(person),at=bare(place),parts=String(title||'').replace(/\[[^\]]*\]/g,' ').split(/\s*[|•]+\s*|\s+[-–—]\s*|\s*[-–—]\s+/).map(s=>s.trim()).filter(Boolean);
 const good=parts.filter(s=>{const b=bare(s);return b&&!(who&&b.includes(who))&&!(at&&(at.includes(b)||b.includes(at)))&&!WORDY.test(s)&&!/^[\d\s./-]+$/.test(s);});
 return (good[0]||parts[0]||title||'').replace(/["“”]+/g,'').trim();
}
const DAY={month:'long',day:'numeric',year:'numeric'};
export const sayDate=d=>!d?'':typeof d==='number'?new Date(d).toLocaleDateString('en-US',{...DAY,timeZone:'America/New_York'}):new Date(d+'T12:00:00').toLocaleDateString('en-US',DAY);
// A section on the picture is its heading, the line that lands it, and its verses.
const fromOutline=o=>o.sections.map(s=>{const ok=s.lines.filter(l=>!l.close),say=ok.filter(l=>l.kind==='turn').at(-1)||ok.find(l=>l.kind==='say'&&l.text);return {heading:s.heading,line:say?.text||'',verses:ok.filter(l=>l.kind==='verse'&&l.ref).map(l=>l.ref).slice(0,3)};});
// The shortest honest form of the link: for the picture, and to send. A podcast's raw feed
// isn't a page anyone can open, so it is left off.
export function shareLink(link){
 let u;try{u=new URL(link);}catch{return '';}
 if(!/^https?:$/.test(u.protocol)||/(\/rss|\/feed)\/?$|\.(xml|rss)$/i.test(u.pathname))return '';
 const v=/(^|\.)youtube\.com$/.test(u.hostname)&&u.searchParams.get('v');if(v)return 'https://youtu.be/'+v;
 for(const k of [...u.searchParams.keys()])if(/^(utm_|_branch|%24|\$|si$|dlsi$|nd$|product$|feature$|fbclid|gclid)/.test(k))u.searchParams.delete(k);
 return u.href;
}
export function shareOf({title,person='',place='',date='',link='',outlines=null,points=[]}){
 const outline=outlines?.[0],full=(outlines||[]).filter(o=>o?.sections?.length).map(o=>({text:'',thought:'',opening:[],closing:[],appeal:'',...o}));
 const base={title:shortTitle(title,person,place),person,place:bare(place)===bare(person)?'':place,date:sayDate(date),link:shareLink(link),text:'',thought:'',sections:[],appeal:'',full,notes:''};
 if(outline?.sections?.length)return {...base,text:outline.text||'',thought:outline.thought||'',sections:fromOutline(outline).slice(0,6),appeal:outline.appeal||outline.closing?.at(-1)||''};
 return {...base,sections:points.filter(p=>p.fit!=='differs'&&!p.close).slice(0,5).map(p=>({heading:p.point,line:'',verses:(p.verses||[]).slice(0,3)}))};
}
// One send, two links (owner, Jan 2 2027: "a link to the notes and a watch"). The watch link is
// in the words; the notes link goes last, alone, because that is the one a phone turns into a picture.
export const sendWords=s=>({text:s.link?`${/youtu/.test(s.link)?'Watch':'Listen to'} “${s.title}”${s.person?`, ${s.person}`:''}:\n${s.link}\n\nRead the complete notes:`:`Read the complete notes on “${s.title}”:`,url:s.notes});
export const OURS='Notes by Jeremiah, in our own words';
export const shareText=s=>[`*${s.title}*`.replace(/\*/g,''),[s.person,s.place,s.date].filter(Boolean).join(' · '),...(s.text?['','Text: '+s.text]:[]),...(s.thought?[s.thought]:[]),...s.sections.flatMap((x,i)=>['',`${i+1}. ${x.heading}`,...(x.line?[x.line]:[]),...(x.verses.length?[x.verses.join('; ')]:[])]),...(s.appeal?['',s.appeal]:[]),...(s.sections.length?['',OURS+'. Check them against the Word.']:[]),...(s.notes?['','Complete notes:',s.notes]:s.link?['',s.link]:[])].join('\n');
