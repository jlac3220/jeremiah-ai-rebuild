// His own say over the Get ideas limit (owner, Jan 2 2027: "increase today spending").
// The $5 a day and $20 a month stay as the starting point. What he adds lasts only for
// that day or month, and there is still a ceiling.
import {createLiveBudget,EXTRACT_BUDGET} from './liveTalkHandler.mjs';
import {redisEval} from './pilotSecurity.mjs';
export const MOST_EXTRA=Object.freeze({day:2500,month:5000}),STEP=500;
const bad=(reason,status=422)=>Object.assign(new Error(reason),{reason,status});
const keys=now=>{const day=new Date(now).toISOString().slice(0,10),month=day.slice(0,7),p=EXTRACT_BUDGET.prefix;return {day:p+'day:'+day,month:p+'month:'+month,extraDay:p+'extra:day:'+day,extraMonth:p+'extra:month:'+month};};
const MGET="return redis.call('MGET',unpack(KEYS))",SET="return redis.call('SET',KEYS[1],ARGV[1],'EX',ARGV[2])";
const extra=(v,most)=>Math.min(most,Math.max(0,Number(v)||0));
export async function limitNow({evalFn=redisEval,now=Date.now()}={}){
 const k=keys(now),[d,m,xd,xm]=await evalFn(MGET,[k.day,k.month,k.extraDay,k.extraMonth],[])||[];
 const one=(used,x,base,most)=>({used:Math.round((Number(used)||0)/10000),extra:extra(x,most),limit:base+extra(x,most),most:base+most});
 return {day:one(d,xd,EXTRACT_BUDGET.dailyCents,MOST_EXTRA.day),month:one(m,xm,EXTRACT_BUDGET.monthlyCents,MOST_EXTRA.month)};
}
// The new total he chose, not "five more", so a dropped line can't add it twice.
export async function setExtra({which,extra:x},{evalFn=redisEval,now=Date.now()}={}){
 if(!['day','month'].includes(which)||!Number.isInteger(x)||x<0||x%STEP||x>MOST_EXTRA[which])throw bad('body',400);
 const k=keys(now);await evalFn(SET,[which==='day'?k.extraDay:k.extraMonth],[x,which==='day'?172_800:2_764_800]);
 return limitNow({evalFn,now});
}
export const createExtractBudget=({env=process.env,evalFn=redisEval,now=()=>Date.now()}={})=>async cost=>{
 const t=now(),l=await limitNow({evalFn,now:t});
 return createLiveBudget({env,evalFn,now:()=>t,own:{...EXTRACT_BUDGET,dailyCents:l.day.limit,monthlyCents:l.month.limit}})(cost);
};
