// Classroom consumer policy for the Jeremiah Communication Engine
// (owner approval #70 7351593099, option A in #81 7351073609).
// Preview-only, flag-gated discussion-answer prototype:
//  - Only in builds where browser speech is already on by default (preview);
//    production ignores the flag entirely.
//  - Only with ?discussionVoice=1 (kept for this tab; ?discussionVoice=0 clears).
//  - Only for discussion (explanation) moves; exact KJV recall is unchanged.
// Browser speech only: no audio is recorded or uploaded by Jeremiah, and no
// /api/practice/* endpoint (server transcription) is ever used by Classroom.
// Grading is unchanged: the learner's words go to the lesson's own Check.
import {createSetupMemory} from '../../shared/voice/micPermission.js';
import {BROWSER_SPEECH_BY_DEFAULT} from './useSpeechDictation.js';

export const DISCUSSION_VOICE_PARAM='discussionVoice';
export const DISCUSSION_VOICE_SESSION_KEY='jeremiah.classroom.discussion-voice';

export function discussionVoiceEnabled({search=typeof window==='undefined'?'':window.location.search,session=typeof sessionStorage==='undefined'?null:sessionStorage,previewBuild=BROWSER_SPEECH_BY_DEFAULT}={}){
 if(!previewBuild)return false;
 let param=null;
 try{param=new URLSearchParams(search).get(DISCUSSION_VOICE_PARAM);}catch{/* ignore */}
 try{
  if(param==='1'){session?.setItem(DISCUSSION_VOICE_SESSION_KEY,'1');return true;}
  if(param==='0'){session?.removeItem(DISCUSSION_VOICE_SESSION_KEY);return false;}
  return session?.getItem(DISCUSSION_VOICE_SESSION_KEY)==='1';
 }catch{return param==='1';}
}

export const usesDiscussionVoice=(move,enabled)=>Boolean(enabled)&&move?.assessmentRole!=='memory_recall'&&move?.interaction?.type!=='scripture_recall';

// Classroom setup memory is separate from Practice's: a learner who set up
// Practice still sees why Classroom listens, once.
export const CLASSROOM_MIC_SETUP_KEY='jeremiah.classroom.mic-setup.v1';
export const classroomMicSetup=createSetupMemory(CLASSROOM_MIC_SETUP_KEY);

// Classroom wording. Practice's copy is about word-for-word recall; this is
// about explaining in the learner's own words.
export function classroomMicSetupCopy({permission='unknown',platform='desktop'}={}){
 return {
  title:'Answer with your voice',
  why:'Jeremiah turns what you say into words on the screen. You can fix anything he misheard, and nothing is checked until you submit it.',
  pause:'Take your time. Pausing to think will not end your answer. Tap Done when you have finished.',
  first:'Your browser will ask to use the microphone. Choose Allow. Jeremiah keeps no recording.',
  blocked:permission==='denied'?'The microphone is turned off for this site in your browser settings, so the browser will not ask. Change it in settings, or type your answer.':null,
  embedded:platform==='embedded'?'Tip: open this page in your phone’s own browser (Safari or Chrome). In-app browsers often ask for the microphone every time.':null,
  typing:'You can always type your answer instead.',
 };
}
