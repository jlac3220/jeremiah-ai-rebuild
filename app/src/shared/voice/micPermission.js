// Jeremiah Communication Engine: microphone permission helpers shared by every
// consumer (Practice, Classroom). Moved from features/practice/micSession.js
// and micSetup.js without behaviour changes; those files re-export them.
// Rules: nothing here ever prompts, never treats anything stored as a browser
// permission, and never tries to get around the browser or operating system.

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

// In-app browsers (Instagram, Facebook, Messenger, LinkedIn, Gmail/Google app,
// Android WebView, iOS WKWebView without "Safari") often ask on every visit
// and may not remember a choice. Best-effort user-agent check only.
export function embeddedBrowser(ua=globalThis.navigator?.userAgent||''){
 if(/FBAN|FBAV|FB_IAB|Instagram|Messenger|LinkedInApp|Line\/|MicroMessenger|Snapchat|TikTok|musical_ly|GSA\//.test(ua))return true;
 if(/Android/.test(ua)&&/; wv\)/.test(ua))return true;
 const ios=/iPhone|iPad|iPod/.test(ua);
 if(ios&&!/Safari\//.test(ua)&&!/CriOS|FxiOS|EdgiOS/.test(ua))return true;
 return false;
}

export function micPlatform({ua=globalThis.navigator?.userAgent||'',standalone=Boolean(globalThis.navigator?.standalone)||Boolean(globalThis.matchMedia?.('(display-mode: standalone)')?.matches),touchMac=(globalThis.navigator?.maxTouchPoints||0)>1&&/Macintosh/.test(ua)}={}){
 if(embeddedBrowser(ua))return 'embedded';
 const ios=/iPhone|iPad|iPod/.test(ua)||touchMac;
 if(ios&&standalone)return 'ios-home';
 if(ios)return /CriOS|FxiOS|EdgiOS/.test(ua)?'ios-other':'ios-safari';
 if(/Macintosh/.test(ua)&&/Safari\//.test(ua)&&!/Chrome|Chromium|Edg\//.test(ua))return 'mac-safari';
 if(/Android/.test(ua))return 'android';
 return 'desktop';
}

// What to do if the browser keeps asking, per platform.
export const MIC_SETTINGS_STEPS={
 'ios-safari':['In Safari, tap “aA” (left of the web address).','Tap Website Settings.','Set Microphone to Allow.','Come back and tap “Enable microphone”.'],
 'mac-safari':['In Safari’s menu bar choose Safari › Settings for This Website (or Settings › Websites › Microphone).','Set Microphone to Allow for this site.','Come back and click “Enable microphone”.'],
 'ios-home':['Open the Settings app › Apps › Safari › Microphone (older iOS: Settings › Safari › Microphone).','Choose Allow (or Ask).','A Home Screen app may still ask again after it is reopened; that is iOS, not Jeremiah.'],
 'ios-other':['Open the Settings app, find this browser, and turn on Microphone.','Or open this page in Safari and use aA › Website Settings › Microphone › Allow.'],
 android:['Tap the icon left of the web address.','Tap Permissions › Microphone › Allow.','Come back and tap “Enable microphone”.'],
 desktop:['Click the icon left of the web address.','Set Microphone to Allow for this site.','Come back and click “Enable microphone”.'],
 embedded:['This page is open inside another app, which may ask every time and not remember your choice.','Open it in Safari (iPhone) or Chrome (Android): use the app’s ⋯ or share menu › “Open in browser”.','Then allow the microphone there once.'],
};

// First-use setup memory, one key per application. Stored: only that setup was
// completed and whether the learner prefers voice or typing. Never a permission.
export function createSetupMemory(key){
 return {
  key,
  read(store){
   try{
    const v=JSON.parse(store?.getItem(key)||'null');
    if(!v||v.done!==true)return null;
    return {done:true,prefer:v.prefer==='typing'?'typing':'voice',at:typeof v.at==='string'?v.at:null};
   }catch{return null;}
  },
  save(store,prefer,now=new Date()){
   const v={done:true,prefer:prefer==='typing'?'typing':'voice',at:now.toISOString()};
   try{store?.setItem(key,JSON.stringify(v));}catch{/* optional */}
   return v;
  },
  clear(store){try{store?.removeItem(key);}catch{/* optional */}},
 };
}

// Show the setup card? Not once completed, and not when the browser already
// reports the microphone as granted.
export function needsMicSetup({setup,permission='unknown'}){
 if(setup?.done)return false;
 return permission!=='granted';
}
