// First-use microphone setup for Practice with Jeremiah (owner request, #69
// 7324109413). Shown inside practice the first time a learner starts, never
// as a recurring modal and never on page load. Rules:
//  - The browser's own prompt is triggered only by the explicit
//    "Enable microphone" tap (through micSession.acquire, inside that tap).
//  - Stored: only that setup was completed and whether the learner prefers
//    voice or typing. Nothing stored is ever treated as browser permission;
//    the Permissions API (where supported) is read, never assumed.
//  - Help never promises permanent permission and never tries to get around
//    the browser or the operating system.
export const MIC_SETUP_KEY='jeremiah.practice.mic-setup.v1';

export function readMicSetup(store){
 try{
  const v=JSON.parse(store?.getItem(MIC_SETUP_KEY)||'null');
  if(!v||v.done!==true)return null;
  return {done:true,prefer:v.prefer==='typing'?'typing':'voice',at:typeof v.at==='string'?v.at:null};
 }catch{return null;}
}
export function saveMicSetup(store,prefer,now=new Date()){
 const v={done:true,prefer:prefer==='typing'?'typing':'voice',at:now.toISOString()};
 try{store?.setItem(MIC_SETUP_KEY,JSON.stringify(v));}catch{/* optional */}
 return v;
}
export function clearMicSetup(store){try{store?.removeItem(MIC_SETUP_KEY);}catch{/* optional */}}

// Show the setup card before a session starts? Not once completed, and not
// when the browser already reports the microphone as granted.
export function needsMicSetup({setup,permission='unknown'}){
 if(setup?.done)return false;
 return permission!=='granted';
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

// The words on the setup card. steps: what to do if the browser keeps asking.
export function micSetupCopy({platform,permission='unknown'}){
 const why='Jeremiah listens while you say the verse, so he can check it word for word. The microphone is used only during practice, and it is turned off when you pause, type, stop or leave the page.';
 const first='Your browser will ask first. Choose Allow. A new browser, a private window or a different web address will ask again, which is normal. If the same address keeps asking, use the steps below.';
 const STEPS={
  'ios-safari':['In Safari, tap “aA” (left of the web address).','Tap Website Settings.','Set Microphone to Allow.','Come back and tap “Enable microphone”.'],
  'mac-safari':['In Safari’s menu bar choose Safari › Settings for This Website (or Settings › Websites › Microphone).','Set Microphone to Allow for this site.','Come back and click “Enable microphone”.'],
  'ios-home':['Open the Settings app › Apps › Safari › Microphone (older iOS: Settings › Safari › Microphone).','Choose Allow (or Ask).','A Home Screen app may still ask again after it is reopened; that is iOS, not Jeremiah.'],
  'ios-other':['Open the Settings app, find this browser, and turn on Microphone.','Or open this page in Safari and use aA › Website Settings › Microphone › Allow.'],
  android:['Tap the icon left of the web address.','Tap Permissions › Microphone › Allow.','Come back and tap “Enable microphone”.'],
  desktop:['Click the icon left of the web address.','Set Microphone to Allow for this site.','Come back and click “Enable microphone”.'],
  embedded:['This page is open inside another app, which may ask every time and not remember your choice.','Open it in Safari (iPhone) or Chrome (Android): use the app’s ⋯ or share menu › “Open in browser”.','Then allow the microphone there once.'],
 };
 return {
  why,first,
  blocked:permission==='denied'?'The microphone is turned off for this site in your browser settings, so the browser will not ask. Use the steps below, then tap “Enable microphone”, or type instead.':null,
  embedded:platform==='embedded'?'Tip: open this page in your phone’s own browser (Safari or Chrome). In-app browsers often ask for the microphone every time.':null,
  repeatTitle:platform==='embedded'?'If it keeps asking':'If your browser asks every time',
  steps:STEPS[platform]||STEPS.desktop,
  typing:'You can always type your answers instead. Nothing is recorded while you type.',
 };
}
