// Who preached, read from a title. Used by the library and the share picture.
const one=(s,n)=>String(s||'').replace(/\s+/g,' ').trim().slice(0,n);
export const TITLE=/^(?:(?:guest|senior|lead|student|youth|associate|assistant|visiting|evangelist|missionary|minister|elder|apostle|bishop|prophet|pastors?|dr|rev|reverend|bro|brother|sis|sister|speaker|speakers|by|with)\.?\s+)+/i;
const HONOR=/\b(?:pastors?|bishop|dr|rev|reverend|bro|brother|sis|sister|evangelist|elder|apostle|minister|missionary)\b\.?\s/i;
const NOT_NAME=/\b(service|church|worship|live|stream|online|sunday|monday|tuesday|wednesday|thursday|friday|saturday|morning|evening|night|bible|study|episode|season|part|ep|am|pm|youth|training|ministry|ministries|panel|testimony|testimonies|worship|praise|music|trailer|promo|highlights|prayer|devotion|conference|revival|camp|choir|series|lesson|the|of|and the|in|to|is|a)\b/i;
export const cleanName=s=>one(s,160).replace(/^["'“]|["'”]$/g,'').replace(TITLE,'').replace(/\s*[,|“"].*$/,'').trim();
// "The God Connection | Senior Pastor Kenneth Carpenter" -> Kenneth Carpenter
export function preacherIn(title,place=''){
 const same=s=>s.toLowerCase().replace(/[^a-z]/g,''),home=same(place);
 const name=read(title);return home&&(home.includes(same(name))||same(name).includes(home))?'':name;
}
function read(title){
 const parts=one(title,300).replace(/\s*\d{1,2}[./]\d{1,2}[./]\d{2,4}/g,'').split(/\s*[|–—•]\s*|\s+-\s+|\s*[()[\]]\s*/).filter(Boolean);
 for(const whole of parts)if(HONOR.test(whole+' ')){const p=whole.slice(whole.search(HONOR)),n=cleanName(TITLE.test(whole)?whole:p);if(/^[A-Z][\w.'’-]+(?: (?:and|&) | )?[A-Z]?/.test(n)&&n.split(' ').length<=7&&!/\d/.test(n))return n;}
 for(const p of parts.slice(1).reverse().map(x=>x.replace(/,.*$/,'')))if(!NOT_NAME.test(p)&&!/\d/.test(p)&&/^(?:[A-Z][a-z.'’]+(?:[A-Z][a-z]+)?|[A-Z]{2}|[A-Z]\.?)(?: (?:[A-Z][a-z.'’]+(?:[A-Z][a-z]+)?|[A-Z]{2}|[A-Z]\.?|&|and)){1,5}$/.test(p))return cleanName(p);
 return '';
}
