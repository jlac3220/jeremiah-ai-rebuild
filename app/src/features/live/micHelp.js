// What to do when the browser won't let him hear (owner's PC, Dec 23 2026: the
// flame said only "Microphone permission is needed to talk", on every page,
// with no way forward). The cause comes from the browser's own error.
export const MIC_BLOCKED='Your browser is blocking the microphone.';
export const MIC_SYSTEM='Your computer is blocking the microphone.';
export const MIC_CLOSED='Jeremiah needs the microphone to hear you. Try again and choose Allow.';
export function micProblem(error){
 const name=error?.name,why=String(error?.message||'');
 if(name==='NotFoundError')return 'No microphone was found.';
 if(name==='NotReadableError')return 'Another app is using the microphone.';
 if(/dismissed/i.test(why))return MIC_CLOSED;
 return /by system/i.test(why)?MIC_SYSTEM:MIC_BLOCKED;
}
export const isMicBlocked=status=>status===MIC_BLOCKED||status===MIC_SYSTEM;
export function micSteps(status,agent=globalThis.navigator?.userAgent||'',touch=globalThis.navigator?.maxTouchPoints||0){
 if(status===MIC_SYSTEM)return /Windows/.test(agent)
  ?['Open Windows Settings, then Privacy & security, then Microphone.','Turn on microphone access, and turn it on for your browser.','Come back and click the flame.']
  :['Open your computer’s privacy settings and find Microphone.','Turn it on for your browser.','Come back and click the flame.'];
 if(/iPhone|iPad/.test(agent)||(/Macintosh/.test(agent)&&touch>1))return ['Tap the menu beside the web address.','Open the settings for this website and allow Microphone.','Tap the flame again.'];
 if(/Android/.test(agent))return ['Tap the icon at the left of the web address.','Open Permissions and allow Microphone.','Tap the flame again.'];
 return ['Click the icon just left of the web address, at the top.','Turn Microphone on.','Click the flame again.'];
}
