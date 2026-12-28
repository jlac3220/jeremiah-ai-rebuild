// What the count says, in a few words.
export function minutesLine({seconds=0,calls=0,limit=null}){
 const n=s=>Math.ceil(s/60),of=(k,w)=>`${k} ${w}${k===1?'':'s'}`;
 if(limit!==null)return `${of(Math.max(0,Math.floor((limit-seconds)/60)),'minute')} of Live left this month`;
 return calls?`${of(n(seconds),'minute')} of Live this month, in ${of(calls,'call')}`:'No Live calls yet this month';
}
