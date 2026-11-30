// One rule for open-ended discussion questions, shared by the learner-facing
// guidance and the grader instructions, so what Jeremiah promises the learner
// and how answers are actually assessed cannot drift apart.
//
// A discussion question is any written explanation task. Rote exact-recall
// items (assessmentRole 'memory_recall', e.g. reciting Deuteronomy 6:4 in the
// KJV) are excluded: their wording IS what is being checked.

export const DISCUSSION_ANSWER_GUIDANCE = {
 heading: 'Answer in your own words.',
 body: 'Jeremiah evaluates your understanding, not your spelling, grammar, or sentence structure. Focus on communicating what you understand.',
};

export function isDiscussionQuestion(move) {
 return Boolean(move)
  && ['free_response', 'mastery_response'].includes(move.type)
  && move.assessmentRole !== 'memory_recall';
}

// Grader rules for discussion questions. The standards remain the sole
// doctrinal authority; these lines only govern how a learner's wording is read.
export const DISCUSSION_GRADING_RULES = [
 'This is an open-ended discussion question. The learner was told: "Answer in your own words. Jeremiah evaluates your understanding, not your spelling, grammar, or sentence structure."',
 'Judge meaning only. Spelling, grammar, punctuation, capitalization, word order, sentence structure, length and fluency are never evidence of misunderstanding.',
 'Answers may be dictated. Same-sound or misheard words (here/hear, won/one, owe/O, Isreal/Israel) are transcription noise, not wrong ideas.',
 'Give full credit to paraphrases and differently worded answers that express the same meaning as the criteria; do not require the lesson\'s vocabulary or any keyword.',
 'Do not forgive substantive doctrinal errors because the rest is well worded or close in sound: a claim that contradicts the standard (for example more than one God, or a distinction of persons in the Godhead) remains an error whatever the phrasing.',
 'Do not invent understanding: never credit an idea the learner did not express, and do not fill gaps from the lesson, the question or the expected answer.',
 'If the meaning is genuinely ambiguous (it could be read as correct or as an error), do not silently resolve it either way: treat that criterion as not yet demonstrated and use followUpPrompt to ask the learner to clarify that specific point.',
];
