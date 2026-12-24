import {evaluateTeachingChoice} from '../../core/classroom/teacherLedEngine.js';
import {askJeremiahTeacher} from '../../services/jeremiahTeacher.js';
import LESSON from '../../core/classroom/content/OG_1_LESSON.js';

// The lesson's one checker, from anywhere outside the lesson page. null when it cannot run.
export async function gradeSpokenAnswer(moveId,answer,state){
 const r=await fetch('/api/jeremiah/live-voice?action=talk-grade',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({moveId,text:answer.text,state:{completedMoveIds:state.completedMoveIds,evidenceIds:state.evidenceIds,misconceptions:state.misconceptions}})});
 return r.ok?(await r.json()).decision:null;
}
export async function gradeAgain(move,answer,state){
 const authored=evaluateTeachingChoice(move,answer);if(authored)return authored;
 const mine=await gradeSpokenAnswer(move.id,answer,state).catch(()=>null);if(mine)return mine;
 return askJeremiahTeacher({standardId:LESSON.standardId,moveId:move.id,learnerResponse:answer,learnerState:{completedMoveIds:state.completedMoveIds,evidenceIds:state.evidenceIds,misconceptions:state.misconceptions}}).catch(()=>null);
}
