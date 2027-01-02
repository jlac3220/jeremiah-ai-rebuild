// The picture itself. Drawn on his own device; nothing is uploaded.
import {OURS} from './sermonShare.js';
export const SCENES=[['heavens','Night sky'],['scrolls','Scroll'],['lamp','Lamp'],['sinai','Mountain'],['cross','The cross']];
const W=1080,M=84,IN=W-M*2,GOLD='#ffd27a',CREAM='#fff8ea',SOFT='#d5dfeb',SERIF='Georgia,"Times New Roman",serif',SANS='-apple-system,"Helvetica Neue",Arial,sans-serif';
const picture=src=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=src;});
const wrap=(c,text,width)=>{const out=[];let l='';for(const w of String(text).split(/\s+/)){const t=l?l+' '+w:w;if(l&&c.measureText(t).width>width){out.push(l);l=w;}else l=t;}if(l)out.push(l);return out;};
export async function shareCard(s,scene='heavens'){
 const [bg,flame]=await Promise.all([picture(`/images/discovery/${scene}.webp`),picture('/brand/jeremiah-glass.svg')]);
 const c0=document.createElement('canvas').getContext('2d'),notes=s.sections.length>0,ops=[];
 // First worked out on paper, so the picture is exactly as tall as the notes need.
 const put=(text,{size,color,font=SERIF,style='',lead=1.28,x=M,width=IN,align='left'},y)=>{c0.font=`${style} ${size}px ${font}`;for(const l of wrap(c0,text,width)){y+=size*lead;const at=y;ops.push(c=>{c.font=`${style} ${size}px ${font}`;c.fillStyle=color;c.textAlign=align;c.fillText(l,align==='center'?W/2:x,at);});}return y;};
 const top=notes?610:1000;let size=132;
 for(;size>62;size-=6){c0.font=`bold ${size}px ${SERIF}`;if(wrap(c0,s.title,IN).length<=(size>100?1:3)&&s.title.split(/\s+/).every(w=>c0.measureText(w).width<=IN))break;}
 c0.font=`bold ${size}px ${SERIF}`;const rows=wrap(c0,s.title,IN).length;
 let y=top-(rows*size*1.08);
 y=put(s.title,{size,color:CREAM,style:'bold',lead:1.08},y);
 if(s.person)y=put(s.person,{size:50,color:GOLD,lead:1.5},y+4);
 const at=[s.place,s.date].filter(Boolean).join('  •  ');if(at)y=put(at,{size:34,color:SOFT,font:SANS,lead:1.45},y);
 y+=40;const bar=y;ops.push(c=>{const g=c.createLinearGradient(M,0,M+340,0);g.addColorStop(0,'#ffb000');g.addColorStop(.5,'#ff4b1f');g.addColorStop(1,'#1f6fe0');c.fillStyle=g;c.fillRect(M,bar,340,7);});
 y+=14;
 if(s.text)y=put(s.text,{size:40,color:GOLD,style:'bold',lead:1.5},y+8);
 if(s.thought)y=put(s.thought,{size:46,color:CREAM,style:'italic',lead:1.34},y+4);
 s.sections.forEach((x,i)=>{
  y+=44;const at0=y,big=x.line||x.heading.length<60;
  ops.push(c=>{c.fillStyle='#ffd27a';c.beginPath();c.arc(M+30,at0+34,30,0,7);c.fill();c.fillStyle='#071a30';c.font=`bold 36px ${SERIF}`;c.textAlign='center';c.fillText(String(i+1),M+30,at0+47);});
  const o={x:M+86,width:IN-86};
  y=put(x.heading,{...o,size:big?46:38,color:CREAM,style:big?'bold':'',lead:big?1.18:1.34},y-4);
  if(x.line)y=put(x.line,{...o,size:36,color:SOFT,font:SANS,lead:1.4},y+6);
  if(x.verses.length)y=put(x.verses.join('   '),{...o,size:34,color:GOLD,style:'bold',lead:1.5},y+2);
 });
 if(s.appeal){y+=34;y=put(s.appeal,{size:42,color:CREAM,style:'italic',lead:1.36},y);}
 const foot=Math.max(y+56,1350-130),H=Math.round(foot+130);
 const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;const c=canvas.getContext('2d');c.textBaseline='alphabetic';c.imageSmoothingQuality='high';
 c.fillStyle='#071a30';c.fillRect(0,0,W,H);
 const ph=notes?820:1180,k=Math.max(W/bg.naturalWidth,ph/bg.naturalHeight),pw=bg.naturalWidth*k;c.drawImage(bg,(W-pw)/2,0,pw,bg.naturalHeight*k);
 c.fillStyle='#071a30';c.fillRect(0,ph,W,H-ph);
 let g=c.createLinearGradient(0,ph*.25,0,ph);g.addColorStop(0,'#071a3000');g.addColorStop(.62,'#071a30c9');g.addColorStop(1,'#071a30');c.fillStyle=g;c.fillRect(0,ph*.25,W,ph*.75+2);
 // A warm glow low on the page, the way a fire lights a room.
 g=c.createRadialGradient(W,H,40,W,H,900);g.addColorStop(0,'#ff6a1f40');g.addColorStop(1,'#ff6a1f00');c.fillStyle=g;c.fillRect(0,Math.max(0,H-900),W,900);
 for(const f of ops)f(c);
 const mark=foot,fh=78,fw=fh*(flame.naturalWidth||472)/(flame.naturalHeight||630);c.drawImage(flame,M,mark,fw,fh);
 c.textAlign='left';c.fillStyle=CREAM;c.font=`bold 38px ${SERIF}`;c.fillText('Jeremiah',M+fw+22,mark+36);c.fillStyle=SOFT;c.font=`28px ${SANS}`;c.fillText(notes?OURS:'Open the Word with Jeremiah',M+fw+22,mark+74);
 const blob=await new Promise(ok=>canvas.toBlob(ok,'image/jpeg',.92));if(!blob)throw new Error('No picture');
 return new File([blob],`${s.title.replace(/[^\p{L}\p{N} ._-]+/gu,' ').trim()||'Message'}.jpg`,{type:'image/jpeg'});
}

// The square picture a phone shows on the link: what it is, who preached it, and where to tap.
export async function coverCard(s,scene='heavens'){
 const [bg,flame]=await Promise.all([picture(`/images/discovery/${scene}.webp`),picture('/brand/jeremiah-glass.svg')]);
 const canvas=document.createElement('canvas');canvas.width=W;canvas.height=W;const c=canvas.getContext('2d');c.imageSmoothingQuality='high';
 const k=Math.max(W/bg.naturalWidth,W/bg.naturalHeight),pw=bg.naturalWidth*k,ph=bg.naturalHeight*k;c.fillStyle='#071a30';c.fillRect(0,0,W,W);c.drawImage(bg,(W-pw)/2,(W-ph)/2,pw,ph);
 let g=c.createLinearGradient(0,0,0,W);g.addColorStop(.15,'#071a3000');g.addColorStop(.6,'#071a30d0');g.addColorStop(1,'#071a30');c.fillStyle=g;c.fillRect(0,0,W,W);
 g=c.createRadialGradient(W*.85,W*1.05,20,W*.85,W*1.05,820);g.addColorStop(0,'#ff6a1f66');g.addColorStop(1,'#ff6a1f00');c.fillStyle=g;c.fillRect(0,0,W,W);
 // From the bottom up, so a long title grows into the picture.
 const fit=(text,size,min,lines,style)=>{let z=size;for(;z>min;z-=4){c.font=`${style} ${z}px ${SERIF}`;if(wrap(c,text,IN).length<=lines&&text.split(/\s+/).every(w=>c.measureText(w).width<=IN))break;}c.font=`${style} ${z}px ${SERIF}`;return {z,rows:wrap(c,text,IN).slice(0,lines+1)};};
 c.textAlign='left';const say='Tap for the complete notes';c.font=`bold 42px ${SANS}`;const bw=c.measureText(say).width+96;
 g=c.createLinearGradient(M,0,M+bw,0);g.addColorStop(0,'#ffdd94');g.addColorStop(1,'#ffbe4d');c.fillStyle=g;c.beginPath();c.roundRect(M,W-84-104,bw,104,26);c.fill();c.fillStyle='#071a30';c.fillText(say,M+48,W-84-37);
 let y=W-84-104-44;g=c.createLinearGradient(M,0,M+340,0);g.addColorStop(0,'#ffb000');g.addColorStop(.5,'#ff4b1f');g.addColorStop(1,'#1f6fe0');c.fillStyle=g;c.fillRect(M,y-8,340,8);y-=48;
 if(s.person){const p=fit(s.person,58,36,1,'');c.fillStyle=GOLD;c.fillText(p.rows[0],M,y);y-=p.z*1.3;}
 const t=fit(s.title,136,60,s.title.length>16?3:1,'bold');c.fillStyle=CREAM;for(const l of t.rows.reverse()){c.fillText(l,M,y);y-=t.z*1.04;}
 const fh=150,fw=fh*(flame.naturalWidth||472)/(flame.naturalHeight||630);c.shadowColor='#ff7a2b';c.shadowBlur=60;c.drawImage(flame,M,Math.max(60,y-fh+6),fw,fh);c.shadowBlur=0;
 const blob=await new Promise(ok=>canvas.toBlob(ok,'image/jpeg',.84));if(!blob)throw new Error('No picture');
 const pic=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]);r.onerror=no;r.readAsDataURL(blob);});
 return {pic,url:'data:image/jpeg;base64,'+pic};
}
