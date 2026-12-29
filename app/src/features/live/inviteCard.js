// The invitation as a picture: the crowd hearing at Pentecost, the flame, and their name
// (owner, Dec 29 2026: in the picture of the apostles, "looks like the same guy").
// Drawn on his own device; nothing is uploaded, and the link is never in the picture.
const W=1080,H=1350,GOLD='#ffd27a',CREAM='#fff8ea',SERIF='Georgia,"Times New Roman",serif';
const picture=src=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=src;});
export async function inviteCard(name){
 const [scene,flame]=await Promise.all([picture('/images/discovery/languages.webp'),picture('/brand/jeremiah-glass.svg')]);
 const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;const c=canvas.getContext('2d');
 c.fillStyle='#071a30';c.fillRect(0,0,W,H);
 const top=W*scene.naturalHeight/scene.naturalWidth;c.imageSmoothingQuality='high';c.drawImage(scene,0,0,W,top);
 let g=c.createLinearGradient(0,top*.42,0,top);g.addColorStop(0,'#071a3000');g.addColorStop(.7,'#071a30d9');g.addColorStop(1,'#071a30');c.fillStyle=g;c.fillRect(0,top*.42,W,top*.58+2);
 g=c.createRadialGradient(W/2,650,20,W/2,650,330);g.addColorStop(0,'#ff8a2b66');g.addColorStop(1,'#ff8a2b00');c.fillStyle=g;c.fillRect(0,320,W,660);
 const fh=236,fw=fh*(flame.naturalWidth||472)/(flame.naturalHeight||630);c.drawImage(flame,(W-fw)/2,532,fw,fh);
 c.textAlign='center';c.textBaseline='alphabetic';
 // The largest size that fits, so a long name stays on one line.
 const line=(text,y,size,color,style='')=>{let s=size;do{c.font=`${style} ${s}px ${SERIF}`;s-=2;}while(c.measureText(text).width>W-140&&s>24);c.fillStyle=color;c.fillText(text,W/2,y);};
 line(`${name}, you’re invited`,868,84,CREAM,'bold');
 line('Open the Word with Jeremiah',936,46,GOLD);
 g=c.createLinearGradient(W/2-150,0,W/2+150,0);g.addColorStop(0,'#ffb000');g.addColorStop(.5,'#ff4b1f');g.addColorStop(1,'#1f6fe0');c.fillStyle=g;c.fillRect(W/2-150,976,300,5);
 line('“For the promise is unto you, and to your',1056,42,CREAM,'italic');
 line('children, and to all that are afar off, even',1112,42,CREAM,'italic');
 line('as many as the Lord our God shall call.”',1168,42,CREAM,'italic');
 line('Acts 2:39',1226,34,GOLD,'bold');
 line('Apostles’ Doctrine • Pentecostal Experience',1300,34,'#c9d6e6');
 const blob=await new Promise(ok=>canvas.toBlob(ok,'image/jpeg',.92));
 if(!blob)throw new Error('No picture');
 return new File([blob],'Jeremiah invitation.jpg',{type:'image/jpeg'});
}
