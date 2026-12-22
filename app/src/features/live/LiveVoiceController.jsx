import {useEffect,useRef} from 'react';
import {createRealtimeTalk} from './realtimeTalkClient.js';
import {parseGoTo,goToResult,openAppPlace} from './liveNavigation.js';
import {LIVE_MOCK_PREVIEW_BUILD} from './liveRoute.js';
import {FLAME_MOVED_EVENT,HANDOVER_EVENT,VOICE_START_EVENT,flameOpening,flamePlace,flameVerse,registerVoiceTap,registerTranscript,setVoice} from './liveVoiceStore.js';
import {createOwnerPasskeyClient,passkeyProblem,passkeySupported} from './ownerPasskeyClient.js';

// Jeremiah on every screen (owner, Dec 13 2026): tap the flame in the bottom
// menu and he answers right where you are. "Start lesson one", "open Acts 2",
// "let's practice Acts 2:38" move the app for you; Bible questions are
// answered from the standards, the same as Talk with Jeremiah. One tap starts
// the call; a tap or a quiet 45 seconds ends it.
//
// A lesson has its own narrator and Practice has its own microphone, so moving
// into either ends the call. So does opening a Live page, which runs its own.
const OWN_CALL=new Set(['talk','lesson']);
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
   setTimeout(()=>{if(go.endsCall)handOver();openAppPlace(go);},AFTER_CONFIRM_MS);
   return JSON.stringify(goToResult(go));
  }};

  function connect(){
   talk.current?.close();
   setVoice({hasTranscript:false});
   const verse=flameVerse(),place=flamePlace();
   window.dispatchEvent(new Event(VOICE_START_EVENT));
   talk.current=createRealtimeTalk({
    mode:'talk',verse,...place,opening:flameOpening(place,verse),localTools:tools,tapToTalk:false,speakFirst:true,idleEndMs:45000,
    startedStatus:'', // the flame itself shows whose turn it is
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
   void talk.current.start();
  }
  let needOwner=false;
  async function verifyThenConnect(){
   setVoice({phase:'connecting',live:false,status:'Confirming it’s you…'});
   try{await createOwnerPasskeyClient().verify();needOwner=false;connect();}
   catch(e){setVoice({phase:'error',live:false,status:passkeyProblem(e)});}
  }
  registerTranscript(()=>talk.current?.transcript()||'');
  registerVoiceTap(()=>{
   const t=talk.current;
   if(t?.isLive()){t.end();return;}
   if(needOwner&&passkeySupported()){verifyThenConnect();return;} // the tap itself starts the passkey
   connect();
  });

  const onHash=()=>{if(OWN_CALL.has(hashNow())&&talk.current?.isLive())handOver();else moved();};
  // They changed page or chapter mid-call: let him know, once it settles.
  let movedTimer=null;
  const moved=()=>{
   clearTimeout(movedTimer);if(!talk.current?.isLive())return;
   movedTimer=setTimeout(()=>{
    const {page,chapter}=flamePlace(),verse=flameVerse();
    const at=verse?`the Practice page, with ${verse} on screen`:chapter?`the Bible page, reading ${chapter}`:page?`the ${page} page`:'';
    if(at)talk.current?.note(`They are now on ${at}. Do not mention this unless they ask about it.`);
   },800);
  };
  window.addEventListener(FLAME_MOVED_EVENT,moved);
  window.addEventListener('hashchange',onHash);
  const onBorrow=()=>{if(talk.current?.isLive())handOver();};
  window.addEventListener('jeremiah:voice-off',end);
  window.addEventListener(HANDOVER_EVENT,onBorrow);
  return ()=>{
   registerVoiceTap(null);registerTranscript(null);
   window.removeEventListener('hashchange',onHash);window.removeEventListener(FLAME_MOVED_EVENT,moved);clearTimeout(movedTimer);
   window.removeEventListener('jeremiah:voice-off',end);
   window.removeEventListener(HANDOVER_EVENT,onBorrow);
   talk.current?.close();
  };
 },[enabled]);

 return null;
}
