import {DISCUSSION_ANSWER_GUIDANCE,isDiscussionQuestion} from '../../core/classroom/answerGuidance';

// Shown beneath every open-ended discussion question (not rote recall items).
export default function OG1AnswerGuidance({move,id}) {
 if(!isDiscussionQuestion(move))return null;
 return <p className="og2-answer-guidance" id={id} data-answer-guidance="discussion">
  <strong>{DISCUSSION_ANSWER_GUIDANCE.heading}</strong> {DISCUSSION_ANSWER_GUIDANCE.body}
 </p>;
}
