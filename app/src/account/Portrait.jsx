import {useState} from 'react';

export function ageText(date){
 if(!date)return '';
 const birthday=new Date(date+'T00:00:00'),today=new Date();
 let age=today.getFullYear()-birthday.getFullYear();
 if(today.getMonth()<birthday.getMonth()||(today.getMonth()===birthday.getMonth()&&today.getDate()<birthday.getDate()))age--;
 return Number.isFinite(age)&&age>=0?(age===0?'Under 1':age===1?'1 year old':age+' years old'):'';
}

export function Portrait({person,index=0}){
 const [broken,setBroken]=useState(null);
 const src=person.profile_image_url;
 const initials=person.name.trim().split(/\s+/).slice(0,2).map(w=>Array.from(w)[0]).join('').toUpperCase();
 return <span className={'jf-face jf-tone'+(index%6)} aria-hidden="true">
  {src&&src!==broken&&/^(https:\/\/|data:image\/(?:png|jpeg|webp);base64,)/i.test(src)
    ?<img alt="" referrerPolicy="no-referrer" src={src} onError={()=>setBroken(src)}/>:initials||'+'}
 </span>;
}

export async function portraitFile(file){
 if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>12*1024*1024)throw Error('format');
 const source=URL.createObjectURL(file);
 try{
  const img=new Image();
  img.src=source;
  await img.decode();
  const size=Math.min(img.naturalWidth,img.naturalHeight);
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,256,256);
  ctx.drawImage(img,(img.naturalWidth-size)/2,(img.naturalHeight-size)/2,size,size,0,0,256,256);
  return canvas.toDataURL('image/jpeg',0.82);
 }finally{URL.revokeObjectURL(source);}
}
