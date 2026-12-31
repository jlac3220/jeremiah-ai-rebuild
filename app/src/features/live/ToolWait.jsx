import {useState} from 'react';
import {accessLabel,confirmAccess} from './access.js';

// What one of the owner's tools shows before it opens, so its page is never blank.
export default function ToolWait({failed}){
 const [note,setNote]=useState('');
 if(!failed)return <p role="status">One moment…</p>;
 return <><p>This didn’t open. Your sign-in may have run out.</p>
  <button type="button" className="nt-gold" onClick={async()=>{try{if(await confirmAccess())window.dispatchEvent(new Event('jeremiah:tools-open'));}catch(e){setNote(e.message);}}}>{accessLabel()}</button>
  <button type="button" className="ac-copy" onClick={()=>window.dispatchEvent(new Event('jeremiah:tools-open'))}>Try again</button>
  {note&&<p className="nt-problem" role="alert">{note}</p>}</>;
}
