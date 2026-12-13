import {useEffect,useRef} from 'react';
import {createRealtimeTalk} from './realtimeTalkClient.js';
import {parseGoTo,goToResult,savePendingGo,openAppPlace,markAutostart} from './liveNavigation.js';
import {LIVE_MOCK_PREVIEW_BUILD} from './liveRoute.js';
import {registerVoiceTap,registerTranscript,setVoice} from './liveVoiceStore.js';
import {createOwnerPasskeyClient,passkeySupported} from './ownerPasskeyClient.js';

// Jeremiah on every screen (owner, Dec 13 2026): tap the flame in the bottom
// menu and he answers right where you are. "Start lesson one", "open Acts 2",
// "let's practice Acts 2:38" move the app for you; Bible questions are
// answered from the standards, the same as Talk with Jeremiah. One tap starts
// the call; a tap or a quiet 45 seconds ends it.
//
// Practice and Talk with Jeremiah run their own calls, so moving there hands
// over: this call ends and theirs starts on arrival. A lesson has its own
// narrator, so moving into one ends the call too.
const session=()=>{try{return window.sessionStorage;}catch{return null;}};
const OWN_CALL=new Set(['talk','talk-practice','lesson']);
const hashNow=()=>String(window.location.hash||'').replace(/^#\/?/,'');
const isLive=p=>!['idle','ended','error'].includes(p);
const AFTER_CONFIRM_MS=2200; // he says "Opening…" first, then the screen moves

export default function LiveVoiceController({enabled=LIVE_MOCK_PREVIEW_BUILD}){
 const talk=useRef(null);

 useEffect(()=>{
  if(!enabled)return undefined;
  const end=()=>talk.current?.end();
  // Handing over to a page with its own call: let go of the microphone now.
  const handOver=()=>{talk.current?.close();setVoice({phase:'idle',live:false,status:''});};

  const tools={names:['go_to'],run:async(_name,args)=>{
   const go=parseGoTo(args);
   if(!go)return JSON.stringify(goToResult(null));
   if(go.target==='ask_jeremiah')return JSON.stringify({opened:'ask_jeremiah',then:'You are already talking with them. Just answer the question.'});
   if(go.route==='talk-practice'){
    // Practice runs its own call: hand over.
    savePendingGo(session(),go);markAutostart(session());
    setTimeout(()=>{handOver();window.location.hash='talk-practice';},AFTER_CONFIRM_MS);
    return JSON.stringify(goToResult(go));
   }
   setTimeout(()=>{if(go.endsCall)handOver();openAppPlace(go);},AFTER_CONFIRM_MS);
   return JSON.stringify(goToResult(go));
  }};

  function connect(){
   talk.current?.close();
   setVoice({hasTranscript:false});
   talk.current=createRealtimeTalk({
    mode:'talk',localTools:tools,tapToTalk:false,speakFirst:true,idleEndMs:45000,
    startedStatus:'Jeremiah is here. Just talk.',
    onPhase:p=>setVoice({phase:p,live:isLive(p)}),
    onStatus:s=>setVoice({status:s}),
    onLines:lines=>{if(lines.some(l=>l.text.trim()))setVoice({hasTranscript:true});},
    onEnded:msg=>{
     if(msg==='owner-only'){
      // Verify right here with the next tap (Dec 13: jumping to the Talk
      // page felt like the flame was a link).
      needOwner=true;
      setVoice({phase:'error',live:false,status:passkeySupported()?'Tap the flame to confirm it’s you (passkey).':'This browser can’t use passkeys. Use Safari or a current Chrome.'});
     }else setVoice({status:msg||''});
    },
   });
   talk.current.start().catch(()=>setVoice({phase:'error',live:false,status:'Could not start. Tap the flame to try again.'}));
  }
  let needOwner=false;
  async function verifyThenConnect(){
   setVoice({phase:'connecting',live:false,status:'Confirming it’s you…'});
   try{await createOwnerPasskeyClient().verify();needOwner=false;connect();}
   catch{setVoice({phase:'error',live:false,status:'Passkey check didn’t finish. Tap the flame to try again.'});}
  }
  registerTranscript(()=>talk.current?.transcript()||'');
  registerVoiceTap(()=>{
   const t=talk.current;
   if(t?.isLive()){t.end();return;}
   if(needOwner&&passkeySupported()){verifyThenConnect();return;} // the tap itself starts the passkey
   connect();
  });

  const onHash=()=>{if(OWN_CALL.has(hashNow())&&talk.current?.isLive())handOver();};
  window.addEventListener('hashchange',onHash);
  window.addEventListener('jeremiah:voice-off',end);
  return ()=>{
   registerVoiceTap(null);registerTranscript(null);
   window.removeEventListener('hashchange',onHash);
   window.removeEventListener('jeremiah:voice-off',end);
   talk.current?.close();
  };
 },[enabled]);

 return null;
}
