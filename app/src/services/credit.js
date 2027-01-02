// "If it's out of money I need to know" (owner, Jan 2 2027). Any part of the app that is
// refused for lack of OpenAI credit says so here, and his devices show one plain notice
// until something works again.
const KEY='jeremiah.credit.out',ears=new Set();
export const BILLING='https://platform.openai.com/settings/organization/billing/overview';
export const isOutOfCredit=code=>/^(no-credit|insufficient_quota|credit_balance_exhausted|billing_hard_limit_reached|billing_not_active)$/.test(String(code||''));
export const creditOut=()=>{try{return localStorage.getItem(KEY)==='1';}catch{return false;}};
export function setCreditOut(out){
 if(creditOut()===out)return;
 try{if(out)localStorage.setItem(KEY,'1');else localStorage.removeItem(KEY);}catch{/* shown only where it happened */}
 for(const f of ears)f();
}
export const onCredit=f=>{ears.add(f);return()=>ears.delete(f);};
