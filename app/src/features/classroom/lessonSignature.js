// Lesson signature presentation gate (lesson visual flow; owner #70
// 7358817616, assignment #81). Presentation only: no content, order, reveal,
// grading, progress, narration, consent or voice behaviour depends on it.
//  - Only in builds with the lesson-signature preview gate (buildFlags.mjs:
//    Vercel preview or explicit local opt-in; never production or the pilot).
//  - On by default in those builds; ?lessonVisual=0 shows the previous
//    presentation for side-by-side review (kept for this tab), ?lessonVisual=1
//    returns to the signature presentation.
// Set at build time in vite.config.js; undefined under plain Node (tests).
// eslint-disable-next-line no-undef
export const LESSON_SIGNATURE_PREVIEW_BUILD=typeof __LESSON_SIGNATURE_PREVIEW__!=='undefined'&&__LESSON_SIGNATURE_PREVIEW__===true;

export const LESSON_VISUAL_PARAM='lessonVisual';
export const LESSON_VISUAL_SESSION_KEY='jeremiah.classroom.lesson-visual';

export function lessonSignatureEnabled({search=typeof window==='undefined'?'':window.location.search,session=typeof sessionStorage==='undefined'?null:sessionStorage,previewBuild=LESSON_SIGNATURE_PREVIEW_BUILD}={}){
 if(!previewBuild)return false;
 let param=null;
 try{param=new URLSearchParams(search).get(LESSON_VISUAL_PARAM);}catch{/* ignore */}
 try{
  if(param==='0'){session?.setItem(LESSON_VISUAL_SESSION_KEY,'classic');return false;}
  if(param==='1'){session?.removeItem(LESSON_VISUAL_SESSION_KEY);return true;}
  return session?.getItem(LESSON_VISUAL_SESSION_KEY)!=='classic';
 }catch{return param!=='0';}
}

// The five chapters are a place in the lesson, not mastery. The eyebrow names
// where the learner is; it never claims an outcome.
export function signatureEyebrow({finish,chapterNumber,total=5}){
 if(finish)return 'LESSON COMPLETE · ASSESSMENT';
 if(chapterNumber<1)return 'THE OPENING';
 return `CHAPTER ${chapterNumber} OF ${total}`;
}
