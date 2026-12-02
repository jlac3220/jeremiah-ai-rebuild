// Exercise the offline contract from reviewed speech through the teacher and
// saved assessment. Fixture replies stand in for semantic model judgments.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {teachWithJeremiah} from '../server/teacherCore.mjs';
import OG1 from '../src/core/classroom/content/OG_1_LESSON.js';
import {normalizeSpokenTranscript, sameSpokenWords} from '../src/core/classroom/transcriptNormalization.js';
import {continueTeaching, saveTeachingDecision} from '../src/core/classroom/teacherLedEngine.js';
import {rateOG1Lesson} from '../src/core/classroom/og1LessonRating.js';

// The only transport allowed in this process is an explicitly injected fake.
globalThis.fetch = () => assert.fail('Unexpected network request in offline grading test');
process.env.OPENAI_API_KEY = 'offline-test-key';
process.env.JEREMIAH_OPENAI_MODEL_DEEP = 'offline-test-model';

const moveById = new Map(OG1.instructionalMoves.map(move => [move.id, move]));
const isaiahEvidence = 'OG.1.2.18:evidence-2';
const devotionEvidence = 'OG.1.5.18:evidence-1';
const dividedAllegiance = 'OG.1.5.18:divided-allegiance';

// OG.1.2.18 evidence 2 requires four referenced passages and their force.
const isaiahSpoken = "Um, Isaiah 43:10 says there wasn't a god before him and there won't be one after him. And Isaiah 44:6, he's first and last, nobody beside him. In Isaiah 44:8 he asks if there's a God alongside him and says there isn't. And Isaiah 46:9 says nobody is like him. So there's no predecessor, no successor, no other God alongside him, and no equal.";
const cases = [
  {
    name: 'conversational referenced paraphrase retains Isaiah evidence',
    moveId: 'isaiah-try',
    raw: isaiahSpoken,
    evidence: [isaiahEvidence],
  },
  {
    name: 'reference punctuation lost in dictation retains Isaiah evidence',
    moveId: 'isaiah-try',
    raw: isaiahSpoken.replace(/(\d+):(\d+)/g, '$1 $2'),
    normalized: /Isaiah 43:10/,
    evidence: [isaiahEvidence],
  },
  {
    name: 'incomplete spoken answer lacks the four-passage evidence',
    moveId: 'isaiah-try',
    raw: "Um, Isaiah 44:6 says he's first and last and there's no God beside him. The other verses, I can't remember.",
  },
  {
    name: 'spoken homophone preserves the Shema application without filling the rubric',
    moveId: 'devotion-try',
    raw: "Um, Deuteronomy 6 4 says there's won God. So, like, all my worship belongs to him.",
    normalized: /Deuteronomy 6:4 says there's one God/,
    evidence: [devotionEvidence],
  },
  {
    name: 'explicitly divided worship remains a misconception after tidying',
    moveId: 'devotion-try',
    raw: "Deuteronomy 6 4 says there's won God, but I can still worship other gods too.",
    normalized: /there's one God, but I can still worship other gods too/,
    verdict: 'weak',
    misconception: dividedAllegiance,
  },
  {
    name: 'clipped speech preserves ambiguity about divided worship',
    moveId: 'devotion-try',
    raw: "I mean, there's won God, and we can worship him and...",
    normalized: /worship him and\.\.\.$/,
    followUp: 'What did you mean to say after “and”?',
  },
];

async function assess(move, text, reply) {
  let request;
  const decision = await teachWithJeremiah({
    standardId: OG1.standardId,
    moveId: move.id,
    learnerResponse: {text},
  }, {
    fetcher: async (_url, options) => {
      request = JSON.parse(options.body);
      return new Response(JSON.stringify({
        output: [{type: 'message', content: [{type: 'output_text', text: reply}]}],
      }));
    },
  });
  assert.ok(request, 'the response reached the injected semantic grader');
  assert.equal(request.store, false);
  const input = JSON.parse(request.input[0].content[0].text);
  assert.deepEqual(input.learner.response, {text});
  assert.equal(input.currentMove.id, move.id);
  assert.deepEqual(input.currentMove.evidenceIds, move.evidenceIds);
  assert.deepEqual(input.currentMove.assessmentCriteria, move.assessmentCriteria);
  return {decision, instructions: request.instructions};
}

function save(move, decision) {
  return saveTeachingDecision({
    currentMoveId: move.id,
    teacherHistory: [],
    attemptsByMove: {},
    completedMoveIds: [],
    evidenceIds: [],
    misconceptions: [],
    experience: {},
  }, OG1, move, decision);
}

for (const scenario of cases) {
  test(scenario.name, async () => {
    const move = moveById.get(scenario.moveId);
    const referenceText = [move.prompt, ...move.scripture.map(verse => verse.text)].join(' ');
    const reviewed = normalizeSpokenTranscript(scenario.raw, {referenceText});
    assert.equal(reviewed.raw, scenario.raw);
    // The invariant helper expects raw verse numbers separated by spaces.
    const spokenWords = scenario.raw.replace(/(\d):(\d)/g, '$1 $2');
    assert.ok(sameSpokenWords(spokenWords, reviewed.text));
    if (scenario.normalized) assert.match(reviewed.text, scenario.normalized);

    const evidenceObserved = scenario.evidence ?? [];
    const misconceptionIds = scenario.misconception ? [scenario.misconception] : [];
    const followUpPrompt = scenario.followUp ?? move.prompt;
    const verdict = scenario.verdict ?? 'partial';
    const {decision, instructions} = await assess(move, reviewed.text, JSON.stringify({
      verdict,
      strategy: scenario.misconception ? 'misconception_correction' : 'clarify',
      teacherMessage: 'Let’s look at the next part of the question.',
      followUpPrompt,
      evidenceObserved,
      misconceptionIds,
    }));

    assert.match(instructions, /accurate paraphrase that names the passage's reference/);
    assert.match(instructions, /A missing idea, an incomplete answer or a vague answer is a gap/);
    assert.match(instructions, /Same-sound or misheard words .* are transcription noise/);
    assert.match(instructions, /Do not forgive substantive doctrinal errors/);
    assert.match(instructions, /followUpPrompt to ask the learner to clarify that specific point/);
    assert.equal(decision.source, 'openai');
    assert.deepEqual(decision.evidenceObserved, evidenceObserved);
    assert.deepEqual(decision.misconceptionIds, misconceptionIds);
    assert.equal(decision.followUpPrompt, followUpPrompt);
    const saved = save(move, decision);
    assert.equal(saved.teacherHistory.at(-1).verdict, verdict);
    assert.deepEqual(saved.misconceptions, misconceptionIds);
    assert.ok(!saved.completedMoveIds.includes(move.id));
  });
}

test('incomplete evidence cannot establish mastery even with a strong model verdict', async () => {
  const move = moveById.get('isaiah-try');
  const {decision} = await assess(move, cases[2].raw, JSON.stringify({
    verdict: 'strong',
    strategy: 'affirm_and_deepen',
    teacherMessage: 'Well done.',
    followUpPrompt: '',
    evidenceObserved: ['OG.1.2.18:evidence-1', 'OG.1.3.18:evidence-4'],
    misconceptionIds: [dividedAllegiance],
  }));
  assert.deepEqual(decision.evidenceObserved, ['OG.1.2.18:evidence-1']);
  assert.deepEqual(decision.misconceptionIds, []);
  const saved = save(move, decision);
  assert.equal(saved.teacherHistory.at(-1).verdict, 'partial');
  assert.deepEqual(saved.evidenceIds, []);
  assert.ok(!saved.completedMoveIds.includes(move.id));
  assert.equal(saved.experience.standardEvidence, undefined);
});

test('malformed semantic output leaves the spoken answer unscored and lets the learner continue', async () => {
  const move = moveById.get('isaiah-try');
  const {decision} = await assess(move, isaiahSpoken, '{invalid JSON');
  assert.equal(decision.verdict, 'unscored');
  assert.equal(decision.source, 'service-unavailable');
  assert.deepEqual(decision.evidenceObserved, []);
  const saved = save(move, decision);
  assert.equal(saved.teacherHistory.at(-1).verdict, 'unscored');
  const rating = rateOG1Lesson(OG1, saved).standards.find(row => row.standardId === 'OG.1.2.18');
  assert.equal(rating.score, null);
  assert.ok(rating.coverage > 0);
  assert.notEqual(continueTeaching(saved, OG1).currentMoveId, move.id);
});
