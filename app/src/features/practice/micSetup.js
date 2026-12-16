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
import {createSetupMemory,embeddedBrowser,micPlatform,MIC_SETTINGS_STEPS,needsMicSetup} from '../../shared/voice/micPermission.js';
// Shared parts (platform detection, settings steps, setup memory) live in the
// Jeremiah Communication Engine (shared/voice); the Practice wording stays here.
export {embeddedBrowser,micPlatform,needsMicSetup};
export const MIC_SETUP_KEY='jeremiah.practice.mic-setup.v1';
const memory=createSetupMemory(MIC_SETUP_KEY);
export const readMicSetup=store=>memory.read(store);
export const saveMicSetup=(store,prefer,now)=>memory.save(store,prefer,now);
export const clearMicSetup=store=>memory.clear(store);

// The words on the setup card. steps: what to do if the browser keeps asking.
export function micSetupCopy({platform,permission='unknown'}){
 const why='Jeremiah listens while you say the verse, so he can check it word for word. The microphone is used only during practice, and it is turned off when you pause, type, stop or leave the page.';
 const first='Your browser will ask first. Choose Allow. A new browser, a private window or a different web address will ask again, which is normal. If the same address keeps asking, use the steps below.';
 const STEPS=MIC_SETTINGS_STEPS;
 return {
  why,first,
  blocked:permission==='denied'?'The microphone is turned off for this site in your browser settings, so the browser will not ask. Use the steps below, then tap “Enable microphone”, or type instead.':null,
  embedded:platform==='embedded'?'Tip: open this page in your phone’s own browser (Safari or Chrome). In-app browsers often ask for the microphone every time.':null,
  repeatTitle:platform==='embedded'?'If it keeps asking':'If your browser asks every time',
  steps:STEPS[platform]||STEPS.desktop,
  typing:'You can always type your answers instead. Nothing is recorded while you type.',
 };
}
