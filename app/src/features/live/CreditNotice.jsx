import {useSyncExternalStore} from 'react';
import {BILLING,creditOut,onCredit,setCreditOut} from '../../services/credit.js';
import {ownerHere} from './ownerPasskeyClient.js';
import './CreditNotice.css';
export default function CreditNotice(){
 const out=useSyncExternalStore(onCredit,creditOut);
 if(!out||!ownerHere())return null;
 return <div className="cn-notice" role="alert"><p><strong>Your OpenAI credit is used up.</strong> Jeremiah can’t talk, answer or get points until you add some.</p><div><a href={BILLING} target="_blank" rel="noreferrer">Add credit</a><button type="button" onClick={()=>setCreditOut(false)}>I added it</button></div></div>;
}
