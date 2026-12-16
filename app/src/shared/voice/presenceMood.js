// State adapter: maps a dictation phase (Classroom useSpeechDictation) onto
// the shared VoicePresence moods, so the flame orb always shows the REAL
// microphone state. Readiness comes from the hook's audio evidence: a
// recognizer that has only "started", or is resuming, is 'preparing', never
// 'listening'. Pure and presentation-only (no grading or turn decisions).
export function dictationPresenceMood({phase,typing=false,issue=null,stalled=false,notReady=false}={}){
 if(typing)return 'typing';
 if(phase==='listening')return 'listening';
 if(phase==='processing')return 'thinking';
 if(['permission','starting','resuming'].includes(phase))return 'preparing';
 if(phase==='reviewing')return 'review';
 if(issue||stalled||notReady)return 'error';
 return 'tap';
}
export const PRESENCE_MOODS=Object.freeze(['speaking','preparing','reading','listening','tap','thinking','typing','paused','studying','review','error']);
