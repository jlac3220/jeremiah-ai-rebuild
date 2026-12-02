// Jeremiah Communication Engine: turn-taking policy for spoken answers.
// Practice recall turns are tuned to verse length (practiceVoice.js:
// SILENCE_END_MS, listenTimeoutFor). A Classroom discussion answer is
// different: the learner thinks while speaking, so a pause must not end the
// answer. The learner finishes with an explicit Done (manual end); a browser
// recognizer that ends on its own during a pause is quietly resumed, and only
// a long silence ends the turn. Nothing here grades or changes words.
export const DISCUSSION_TURN=Object.freeze({
 name:'discussion',
 manualDone:true,
 // Silence, measured from the last words heard, after which the turn ends by
 // itself and the learner reviews the transcript (nothing is graded).
 quietLimitMs:20_000,
 // Bound on automatic resumes, so a recognizer that keeps ending cannot loop.
 maxResumes:12,
});

// Called when the browser recognizer ends. true = start a fresh recognizer
// that continues the same answer. Never after the learner's Done/Stop, an
// error (including a denial), an interruption, before audio ever started, or
// past the policy's limits.
export function shouldResumeAfterEnd({policy,stopped,failed,ready,disabled=false,hidden=false,quietMs,resumes,recordingMs=0,maxRecordingMs=Infinity}){
 if(!policy||!policy.manualDone)return false;
 if(stopped||failed||!ready||disabled||hidden)return false;
 if(!(quietMs<policy.quietLimitMs))return false;
 if(resumes>=policy.maxResumes)return false;
 if(recordingMs>=maxRecordingMs)return false;
 return true;
}
