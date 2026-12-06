import {useState} from 'react';
import BrandLogo from '../../shared/brand/BrandLogo.jsx';
import LiveConversation from './LiveConversation.jsx';
import './JeremiahLiveMock.css';

// "Talk with Jeremiah" page: owner-only, adult spoken conversation
// (assignments #81 7383683310, 7384207221; hands-free #81 7390915920).
// Reachable only at #live-voice in preview builds (liveRoute.js), linked
// from Ask Jeremiah. It is the Ask surface of the shared, gated conversation
// (LiveConversation.jsx, #81 7412625248); Lessons and Practice open the same
// conversation in a sheet (LiveTalkSheet.jsx).
const ASK=Object.freeze({kind:'ask'});
export default function JeremiahVoicePreview(){
 const [status,setStatus]=useState(null);
 const ownerTest=status?.acceptance?.mode==='owner-private-test';
 return <div className="jl">
  <header className="jl-head">
   <div className="jl-head-bar"><BrandLogo/><span className="jl-pill">{ownerTest?'Owner private test':'Owner voice preview'}</span></div>
   <a className="jl-back" href="#askJeremiah">← Ask Jeremiah</a>
   <h1>Talk with Jeremiah</h1>
   <p>A spoken conversation about Jeremiah’s approved One God and New Birth standards (KJV). Just talk: Jeremiah listens, answers, and you can interrupt him. You can also type. Adult owner trial; not graded; nothing is stored.</p>
  </header>
  <main className="jl-body">
   <LiveConversation surface={ASK} onStatus={setStatus}/>
  </main>
 </div>;
}
