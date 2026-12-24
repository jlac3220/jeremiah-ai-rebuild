import { feedbackFor } from './chapterStudy.js';
import { compareScriptureRecall } from './scriptureRecall.js';
import { createLearningState, advanceUnscoredMove, recordAttempt, resolveNextMoveId, updateLearningExperience, markLearningMilestones } from './learningEngine.js';

export function evaluateTeachingChoice(move, learnerResponse) {
 if (move.interaction?.type === 'scripture_recall') {
  // Compare the KJV text for words only. Punctuation, case, whitespace and
  // common dictation sound-alikes (O/oh, hear/here) do not indicate recall
  // failure. No generative model or keyword shortcut is used.
  const comparison=compareScriptureRecall(move.interaction.expectedText,learnerResponse?.text);
  const accurate=comparison.accurate;
  const close=comparison.status==='close';
  return {
   verdict:accurate?'strong':'weak',
   strategy:accurate?'affirm_and_deepen':'scripture_revisit',
   source:'lesson',
   recallStatus:comparison.status,
   recallDifferences:comparison.differences,
   teacherMessage:accurate
    ? 'You recalled the KJV wording accurately. Next, explain what that confession means and how the Scriptures support it.'
    : close
     ? `Very close — one word differs from the KJV. If you spoke your answer, check the transcript for a misheard word, or review ${move.interaction.reference||'the verse'} and try again. Your explanation can continue without calling this recall mastered.`
     : `Your attempt is saved, but the wording is not yet the complete KJV verse. Review ${move.interaction.reference||'the verse'} and practice the words before trying again. Your explanation can continue without calling this recall mastered.`,
   followUpPrompt:'Continue to explain the confession in its scriptural setting.',
   evidenceObserved:accurate?(move.evidenceIds||[]):[],
   misconceptionIds:[]
  };
 }
 if (move.interaction?.type === 'reasoning') {
  const task=move.interaction;
  const claim=task.claims.find(item=>item.id===learnerResponse?.claimId);
  const reason=task.reasons.find(item=>item.id===learnerResponse?.reasonId);
  const correctClaim=claim?.id===task.answer.claim;
  const correctReason=reason?.id===task.answer.reason;
  const strong=Boolean(claim && reason && correctClaim && correctReason);
  return {verdict:strong?'strong':'weak',strategy:strong?'affirm_and_deepen':'clarify',source:'lesson',
   teacherMessage:strong?'Your conclusion and its supporting reason fit together. Keep that reasoning when the example changes.':correctClaim?'Your conclusion fits, but its supporting reason needs work.':correctReason?'You found relevant evidence. Reconsider the conclusion you connected to it.':'Reconsider both the conclusion and the evidence used to support it.',
   itemResults:[{id:'claim',correct:Boolean(correctClaim),message:claim?.feedback || 'Choose a conclusion.'},{id:'reason',correct:Boolean(correctReason),message:reason?.feedback || 'Choose a supporting reason.'}],
   evidenceObserved:[],misconceptionIds:[]};
 }
 if (move.interaction?.type === 'match') {
  const placements=learnerResponse?.placements || {};
  const results=move.interaction.items.map(item=>({id:item.id,correct:placements[item.id]===item.answer,message:item.explanation}));
  const strong=results.every(item=>item.correct);
  return {verdict:strong?'strong':'weak',strategy:strong?'affirm_and_deepen':'clarify',source:'lesson',
   teacherMessage:strong?'You connected every item to its evidence. Now carry the reasoning into a new situation.':'Some connections do not match the Scripture evidence yet. Review the explanations and carry that insight into the next activity.',
   itemResults:results,evidenceObserved:strong?(move.evidenceIds || []):[],misconceptionIds:[]};
 }
 if (!move.authoredFeedback) return null;
 const selected=learnerResponse?.choiceIds || [];
 const choice=selected.length===1 ? move.choices.find(c=>c.id===selected[0]) : null;
 const strong=Boolean(choice && move.expectedChoiceIds.length===1 && move.expectedChoiceIds[0]===choice.id);
 return {
  verdict:strong?'strong':'weak', strategy:strong?'affirm_and_deepen':'clarify',
  teacherMessage:choice?.teachingMessage || 'Choose one explanation so we can work through your reasoning.',
  followUpPrompt:strong?'':(move.next.weak===move.id?'Use the explanation above to reconsider the situation.':'Let’s approach the distinction through a different example.'),
  evidenceObserved:strong?(move.evidenceIds || []):[],misconceptionIds:[],source:'lesson',
 };
}

export function saveTeachingDecision(state, content, move, decision) {
 if (state.currentMoveId!==move.id || state.experience?.teachingDecision?.moveId===move.id) return state;
 // A reported strong answer without rubric evidence cannot mark a written task mastered.
 const isOG1=content.standardId==='OG.1.LESSON.18';
 const isWritten=['free_response','mastery_response'].includes(move.type);
 let checked=decision;
 // Guard the state boundary too: an old server or malformed response must
 // never convert an unavailable OG.1 evaluation into measured understanding.
 if(isOG1 && isWritten && ['fallback','service-unavailable'].includes(checked?.source)){
  checked={...checked,verdict:'unscored',strategy:'continue_without_grade',
   teacherMessage:'Your explanation is saved, but Jeremiah could not assess it right now. This answer will not count toward your score; you may continue learning.',
   evidenceObserved:[],misconceptionIds:[]};
 }
 if (!(['strong','partial','weak'].includes(checked?.verdict) || (isOG1 && checked?.verdict==='unscored')) || typeof checked?.teacherMessage!=='string' || !checked.teacherMessage.trim()) {
  checked=isOG1 && isWritten
   ? {verdict:'unscored',strategy:'continue_without_grade',source:'service-unavailable',teacherMessage:'Your answer was saved but could not be assessed. It will not count toward your score.',evidenceObserved:[],misconceptionIds:[]}
   : {verdict:'partial',strategy:'encourage_retry',source:'fallback',teacherMessage:'Your explanation is saved, but the assessment response was incomplete. Please try again.',evidenceObserved:[],misconceptionIds:[]};
 }

 if (['free_response','mastery_response'].includes(move.type) && checked.verdict==='strong' && !(move.evidenceIds || []).every(id=>checked.evidenceObserved?.includes(id))) {
  checked={...checked,verdict:'partial',teacherMessage:'Your answer is saved, but the assessment did not establish every part of this task. Review the question and develop the missing reasoning.',evidenceObserved:[]};
 }
 if(content.coveredStandards && state.experience?.drafts?.[move.id]?.usedSupport && checked.verdict==='strong') {
  checked={...checked,verdict:'partial',supportedPass:true,evidenceObserved:[],teacherMessage:'Your supported explanation meets the criteria. Close the support and try again from memory in your own words to establish independent understanding.'};
 }
 let next=recordAttempt(state,move,checked);
 if(content.coveredStandards && checked.verdict==='strong' && move.evidenceIds?.length) {
  const established=next.experience?.standardEvidence || {};
  next=updateLearningExperience(next,{standardEvidence:{
   ...established,
   ...Object.fromEntries((move.standardIds || []).map(id=>[id,{
    ...established[id],
    evidenceIds:[...new Set([...(established[id]?.evidenceIds||[]),...move.evidenceIds])],
    moveId:move.id,establishedAt:Date.now()
   }]))
  }});
 }
 if(checked.verdict==='strong' && move.scripture?.length) next=markLearningMilestones(next,['scripture']);
 if(isOG1) next=updateLearningExperience(next,{feedback:{...(next.experience?.feedback || {}),[move.id]:feedbackFor(move,checked,Boolean(state.experience?.drafts?.[move.id]?.usedSupport))}});
 return updateLearningExperience(next,{teachingDecision:{moveId:move.id,decision:checked}});
}

// A question answered again later, from What to study. Their place does not move.
export function answerAgain(state, content, move, decision, draft={}) {
 const at=updateLearningExperience({...state,currentMoveId:move.id},{teachingDecision:null,drafts:{[move.id]:{...(state.experience?.drafts?.[move.id]||{}),...draft,usedSupport:false}}});
 const next=saveTeachingDecision(at,content,move,decision);
 return updateLearningExperience({...next,currentMoveId:state.currentMoveId},{teachingDecision:state.experience?.teachingDecision||null});
}

export function continueTeaching(state, content) {
 const move=content.instructionalMoves.find(m=>m.id===state.currentMoveId);
 if(!move) return state;
 if(move.type==='teach') return advanceUnscoredMove(state,move);
 const feedback=state.experience?.teachingDecision;
 if(!feedback || feedback.moveId!==move.id) return state;
 const nextId=content.standardId==='OG.1.LESSON.18' ? (move.next?.strong || move.next?.continue || move.id) : resolveNextMoveId(move,feedback.decision.verdict,feedback.decision.strategy);
 const retryDraft=state.experience?.drafts?.[move.id];
 const independentRetry=content.coveredStandards && nextId===move.id && retryDraft?.usedSupport && feedback.decision.supportedPass;
 const next=updateLearningExperience({...state,currentMoveId:nextId},{teachingDecision:null,...(independentRetry?{drafts:{[move.id]:{...retryDraft,supportedResponse:retryDraft.responseText,responseText:'',usedSupport:false}}}: {})});
 return nextId==='complete'?markLearningMilestones(next,['complete']):next;
}

export function restartTeaching(content, state) {
 const fresh=createLearningState(content,'review');
 // Keep a versioned snapshot of the *entire previous run*, not just its draft
 // answers. The lesson promises that restart will preserve earlier evidence.
 // Avoid recursively nesting prior runs inside every new archive record.
 const {previousRuns:oldRuns,earlierLesson,...runExperience}=state.experience || {};
 const archived={
  archiveVersion:1,archivedAt:Date.now(),standardId:state.standardId,
  curriculumVersion:state.curriculumVersion,sourceRevision:state.sourceRevision,
  presetId:state.presetId,currentMoveId:state.currentMoveId,
  completedMoveIds:state.completedMoveIds || [],
  attemptsByMove:state.attemptsByMove || {},
  evidenceIds:state.evidenceIds || [],
  misconceptions:state.misconceptions || [],
  teacherHistory:state.teacherHistory || [],
  milestones:state.milestones || {},
  encounterData:state.encounterData || null,
  // Retain the full exit exam (answers, attempts, results, and best score),
  // standard evidence, teacher feedback, drafts, and scene progress.
  experience:runExperience,
  // Preserve earlierLesson's documented shortcuts for old consumers.
  drafts:runExperience.drafts || {},
  standardEvidence:runExperience.standardEvidence || {},
  exitExam:runExperience.exitExam || null,
 };
 const previousRuns=[
  ...(Array.isArray(oldRuns)?oldRuns:[]),
  ...(earlierLesson?[earlierLesson]:[]),
 ];
 // A new run starts unmastered. Any mastery earned before restart remains
 // visible in earlierLesson/previousRuns, never assigned to the new attempt.
 return {...fresh,experience:{...fresh.experience,restartAt:Date.now(),earlierLesson:archived,previousRuns}};
}

// Preview navigation: advance beyond discussion checks without awarding evidence or mastery.
export function skipTeachingMove(state, content) {
 const move=content.instructionalMoves.find(item=>item.id===state.currentMoveId);
 if(!move || move.type==='teach' || move.type==='complete') return state;
 const nextId=resolveNextMoveId(move,'strong','affirm_and_deepen');
 if(!nextId || nextId===move.id) return state;
 return updateLearningExperience({...state,currentMoveId:nextId},{teachingDecision:null,skippedMoveIds:[...new Set([...(state.experience?.skippedMoveIds || []),move.id])]});
}
