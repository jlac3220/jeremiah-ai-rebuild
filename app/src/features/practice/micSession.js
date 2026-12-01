// One microphone per practice page (owner request, #69 7322670638): fewer
// browser permission prompts without keeping the microphone on when it is
// not needed. Rules:
//  - The browser is asked only from an explicit voice tap (Start, Resume,
//    Use voice / Try voice again, back from 'Read before you try'). Never on
//    the home screen, never on a timer, never in a retry loop.
//  - Within an active session the one authorized stream is reused. Pause,
//    'Read before you try' and typing disable its track (no audio captured);
//    after IDLE_RELEASE_MS of that, or on leaving the session, hiding the
//    page or closing it, the stream is released (tracks stopped).
//  - At most one getUserMedia request is in flight.
//  - After a denial the browser is not asked again until the learner taps
//    "Try voice again" or starts a new session, and not at all while the
//    Permissions API reports 'denied' (that state only ever skips a request;
//    'granted' is never assumed from anything we stored).
// createCapture is createWebVoiceCapture (injected so tests run offline).
export const IDLE_RELEASE_MS=60_000;

export function createMicSession({createCapture,permissionState=()=>'unknown',setTimeoutFn=globalThis.setTimeout?.bind(globalThis),clearTimeoutFn=globalThis.clearTimeout?.bind(globalThis),idleReleaseMs=IDLE_RELEASE_MS,onDiag=()=>{}}){
 let capture=null,idleTimer=null,requests=0;
 const diag=s=>{try{onDiag(s);}catch{/* optional */}};
 const clearIdle=()=>{if(idleTimer!=null){clearTimeoutFn(idleTimer);idleTimer=null;}};
 // A stand-in that never touches the browser: every turn reports not-allowed.
 const deniedCapture=()=>({isClosed:false,isLive:false,result:{error:'not-allowed'},open:()=>Promise.resolve({error:'not-allowed'}),recordTurn:()=>Promise.resolve({error:'not-allowed'}),suspend(){},wake(){},finishTurn(){},close(){this.isClosed=true;}});
 const release=()=>{clearIdle();if(capture){capture.close();capture=null;}};
 return {
  get capture(){return capture;},
  get requests(){return requests;},
  // Call synchronously inside the tap. retry: the learner asked to try voice
  // again (or started a new session), so an earlier denial may be retried.
  acquire({retry=false}={}){
   clearIdle();
   const denied=capture?.result?.error==='not-allowed';
   // Reuse: still asking, or open and live.
   if(capture&&!capture.isClosed&&!denied&&(capture.result===null||capture.isLive)){capture.wake();return capture;}
   if(denied&&!retry){diag('mic denied: not asking again until Try voice again');return capture;}
   release();
   if(permissionState()==='denied'){diag('mic blocked in browser settings: not asking');capture=deniedCapture();return capture;}
   capture=createCapture();requests++;
   void capture.open();
   return capture;
  },
  // Not listening for a while (pause, reading, typing): no audio captured.
  suspend(){
   if(!capture)return;
   capture.suspend();
   clearIdle();
   idleTimer=setTimeoutFn(()=>{idleTimer=null;diag('mic idle: released');release();},idleReleaseMs);
  },
  release,
 };
}

// Short, platform-specific help after the microphone was not allowed.
export function micHelp({ua=globalThis.navigator?.userAgent||'',standalone=Boolean(globalThis.navigator?.standalone)||Boolean(globalThis.matchMedia?.('(display-mode: standalone)')?.matches),touchMac=(globalThis.navigator?.maxTouchPoints||0)>1&&/Macintosh/.test(ua)}={}){
 const ios=/iPhone|iPad|iPod/.test(ua)||touchMac;
 if(ios&&standalone)return 'On iPhone or iPad: open Settings › Safari › Microphone and choose Allow (or Ask), then come back and tap “Try voice again”. A Home Screen app may ask again after it is reopened.';
 if(ios)return 'On iPhone or iPad: tap “aA” in the address bar › Website Settings › Microphone › Allow, then tap “Try voice again”.';
 if(/Android/.test(ua))return 'On Android: tap the icon left of the web address › Permissions › Microphone › Allow, then tap “Try voice again”.';
 return 'Click the icon left of the web address, set Microphone to Allow, then click “Try voice again”.';
}

// Keeps the browser's microphone permission state current where the
// Permissions API supports it (never prompts). Returns an unsubscribe function.
export function watchMicPermission(onState,{permissions=globalThis.navigator?.permissions}={}){
 let status=null,stopped=false;
 const update=()=>{if(!stopped&&status)onState(status.state);};
 try{
  if(typeof permissions?.query!=='function')return ()=>{};
  permissions.query({name:'microphone'}).then(s=>{status=s;update();try{s.addEventListener?.('change',update);}catch{/* optional */}}).catch(()=>{});
 }catch{/* unsupported */}
 return ()=>{stopped=true;try{status?.removeEventListener?.('change',update);}catch{/* optional */}};
}
