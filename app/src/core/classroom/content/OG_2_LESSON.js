// DRAFT (issue #165): OG.2, chapters 1 and 2 only (OG.2.1.18 and OG.2.2.18).
// Not registered in classroomContentRegistry.js, so no learner can open it.
// OG.2.3 waits for the rest of its Level 4 text, which is cut off in og.json.
//
// Every teaching move carries `trace`: the approved standard text it rests on,
// quoted verbatim. scripts/test-og2-lesson.mjs fails if a trace is no longer in
// the standards, or if any Scripture here differs from the app's KJV text.
import { curriculumContentRegistry, CURRICULUM_STUDIES } from './curriculumContent.js';
import { discussionCriterion } from '../answerGuidance.js';

export const OG2_STANDARD_IDS = Object.freeze(['OG.2.1.18', 'OG.2.2.18']);
// Signature of the standards text these chapters were written from. If a
// standard is revised, the test fails and the chapter needs to be reviewed.
export const OG2_WRITTEN_FROM = Object.freeze({ 'OG.2.1.18': '1b33964d', 'OG.2.2.18': '775b0725' });

const study = CURRICULUM_STUDIES.find(s => s.id === 'OG');
const domain = study.domains.find(d => d.id === 'OG.2');
const [spirit, attributes] = OG2_STANDARD_IDS.map(id => study.standards.find(s => s.id === id));
const base = curriculumContentRegistry[spirit.id];

const verse = (reference, text, note) => ({ reference, text, note });
const from = (source, text) => ({ source, text });

const john424 = verse('John 4:24', 'God is a Spirit: and they that worship him must worship him in spirit and in truth.', 'KJV. Jesus says what God is.');
const deut415 = verse('Deuteronomy 4:15', 'Take ye therefore good heed unto yourselves; for ye saw no manner of similitude on the day that the LORD spake unto you in Horeb out of the midst of the fire:', 'KJV. “Similitude” means a form or likeness.');
const exodus32 = verse('Exodus 3:2', 'And the angel of the LORD appeared unto him in a flame of fire out of the midst of a bush: and he looked, and, behold, the bush burned with fire, and the bush was not consumed.', 'KJV. The burning bush, one of the appearances the standards name.');
const john114 = verse('John 1:14', 'And the Word was made flesh, and dwelt among us,', 'KJV excerpt. The incarnation.');
const psalm902 = verse('Psalm 90:2', 'even from everlasting to everlasting, thou art God.', 'KJV excerpt. No beginning, and no dependence on anything outside himself.');
const isaiah4028 = verse('Isaiah 40:28', 'there is no searching of his understanding.', 'KJV excerpt. His knowledge has no limits.');
const rev196 = verse('Revelation 19:6', 'Alleluia: for the Lord God omnipotent reigneth.', 'KJV excerpt. “Omnipotent” means all-powerful.');
const jer2324 = verse('Jeremiah 23:24', 'Do not I fill heaven and earth? saith the LORD.', 'KJV excerpt. No place holds him in or shuts him out.');
const mal36 = verse('Malachi 3:6', 'For I am the LORD, I change not;', 'KJV excerpt. His nature and purposes are stable.');
const col23 = verse('Colossians 2:3', 'In whom are hid all the treasures of wisdom and knowledge.', 'KJV. Said of Christ.');
const col116 = verse('Colossians 1:16', 'all things were created by him, and for him:', 'KJV excerpt. Said of Christ.');
const matt1820 = verse('Matthew 18:20', 'For where two or three are gathered together in my name, there am I in the midst of them.', 'KJV. Jesus’ own promise.');
const col119 = verse('Colossians 1:19', 'For it pleased the Father that in him should all fulness dwell;', 'KJV.');
const col29 = verse('Colossians 2:9', 'For in him dwelleth all the fulness of the Godhead bodily.', 'KJV. The verse that gathers all five together.');
const john46 = verse('John 4:6', 'Jesus therefore, being wearied with his journey, sat thus on the well:', 'KJV excerpt. Real human tiredness.');
const mark1332 = verse('Mark 13:32', 'But of that day and that hour knoweth no man, no, not the angels which are in heaven, neither the Son, but the Father.', 'KJV.');
const ofGod = [psalm902, isaiah4028, rev196, jer2324, mal36];
const ofJesus = [col23, col116, matt1820, col119, col29];

const show = (id, standard, title, teaching, scripture, next, trace) => ({ id, type: 'teach', stageId: 'truth', phase: 'Show me', standardIds: [standard.id], title, teaching, scripture, next: { continue: next }, trace });
const match = (id, standard, title, prompt, items, options, next, trace, activityLabel) => ({ id, type: 'scenario', stageId: 'checkpoint', phase: 'Guide me', standardIds: [standard.id], title, prompt, teaching: ['Try it yourself first. After you check, we will look at why each one fits, and you can change any that need another look.'], interaction: { type: 'match', items, options }, evidenceIds: [], next: { strong: next, partial: id, weak: id }, trace, activityLabel });
const reason = (id, standard, title, scenario, task, next, trace) => ({ id, type: 'scenario', stageId: 'checkpoint', phase: 'Guide me', standardIds: [standard.id], title, teaching: [scenario], prompt: `${scenario} Choose the best answer, then the reason that supports it.`, interaction: { type: 'reasoning', ...task }, evidenceIds: [], next: { strong: next, partial: id, weak: id }, trace });
// Graded only on the standard's own evidence levels it asks for, verbatim.
const part = (id, standard, levels, title, prompt, next, scripture) => {
 const evidence = standard.evidence.filter(e => levels.includes(Number(e.level)));
 return { id, type: 'free_response', stageId: 'checkpoint', phase: 'Let me try', title, prompt, teaching: ['Answer in your own words. You can open the help drawer, but then it counts as a helped try; a fresh try without help shows you have it on your own.'], standardIds: [standard.id], assessmentCriteria: evidence.map(e => discussionCriterion(e.text)), evidenceIds: evidence.map(e => `${standard.id}:evidence-${e.level}`), scripture, next: { strong: next, partial: id, weak: id } };
};

const instructionalMoves = [
 // Chapter 1. Form: claim clinic.
 show('spirit-show', spirit, 'What do you picture?', [
  'When you hear the word “God,” what do you see? Many people picture a large, glowing human. Hold that picture up to Scripture. Jesus says, “God is a Spirit.” At Horeb, Israel heard God speak out of the fire, and Moses reminds them they saw no form at all.',
  'A spirit is not a physical being. God has no body, no edges, and no one spot where he is kept. He is not made of parts, so he cannot be divided. This is not one description among many. It guides how we read everything else the Bible says about God.',
  'Then what did Moses see at the bush? God showed himself in a visible way for a time. The fire was a sign of his presence, not the shape of God.',
  'And Jesus? God did not stop being Spirit and turn into a man. He took on real human nature, clothing himself in it, without ceasing to be Spirit.'
 ], [john424, deut415, exodus32, john114], 'spirit-guide', [
  from('OG.2.1.18', 'they imagine a large glowing human'),
  from('OG.2.1.18', '"God is a Spirit" is not one description among many'),
  from('OG.2.1.18', 'a spirit is not a physical being, does not have a body, and is not localized'),
  from('OG.2.1.18', 'God cannot be divided into parts'),
  from('OG.2', 'Israel saw no form at Sinai'),
  from('OG.2.1.18', 'they were temporary, representational, not God\'s actual form'),
  from('OG.2.5.18', 'the burning bush'),
  from('OG.2.1.18', 'God clothed himself in human nature without ceasing to be Spirit')
 ]),
 match('spirit-guide', spirit, 'Claim clinic', 'Hold each claim up to “God is a Spirit.” Does it fit, or does it need correcting?', [
  { id: 'body', label: '“The Father has a body, like ours but greater.”', answer: 'corrects', explanation: 'A spirit does not have a body, and Israel “saw no manner of similitude” (Deuteronomy 4:15).' },
  { id: 'place', label: '“God is not held in one place.”', answer: 'fits', explanation: 'A spirit is not bounded by space. “Do not I fill heaven and earth?” (Jeremiah 23:24).' },
  { id: 'parts', label: '“God is made of parts that add up to one.”', answer: 'corrects', explanation: 'God is not composed of parts, so he cannot be divided into them.' },
  { id: 'bush', label: '“The fire in the bush was a temporary sign, not God’s actual shape.”', answer: 'fits', explanation: 'The appearances were temporary and representational. They showed God’s presence, not his form.' },
  { id: 'changed', label: '“In Jesus, God stopped being Spirit and changed into a man.”', answer: 'corrects', explanation: 'God took on real human nature without ceasing to be Spirit. It was not a transformation.' }
 ], [{ id: 'corrects', label: 'Needs correcting' }, { id: 'fits', label: 'Fits “God is a Spirit”' }], 'spirit-recite', [
  from('OG.2.1.18', 'the Father does not have a body (refuting some Latter-Day Saint claims)'),
  from('OG.2.1.18', 'immaterial, unlimited, non-composite, and not bounded by space or form'),
  from('OG.2.1.18', 'a genuine assumption of human nature by an immaterial God (not a transformation)')
 ], 'Claim clinic'),
 { id: 'spirit-recite', type: 'free_response', assessmentRole: 'memory_recall', stageId: 'checkpoint', phase: 'Let me try', standardIds: [spirit.id], title: 'Remember what Jesus said', prompt: 'Without looking, write John 4:24 from memory. Capitalization and punctuation do not count against you. You can read the verse again after you check.', teaching: ['First get the words down. Explaining them comes next.'], assessmentCriteria: [spirit.evidence[0].text], evidenceIds: [], interaction: { type: 'scripture_recall', reference: 'John 4:24', expectedText: john424.text }, scripture: [], next: { strong: 'spirit-try', partial: 'spirit-try', weak: 'spirit-try' } },
 part('spirit-try', spirit, [1, 2], 'Explain “God is a Spirit”', 'What does John 4:24 say God is, and does he have a physical form? Explain what that means about a body, about place, and about parts.', 'spirit-apply', [john424, deut415]),
 part('spirit-apply', spirit, [3], 'What did Moses see?', 'If God is a Spirit, how should we understand the times he appeared in a way people could see, like the burning bush?', 'spirit-defend', [john424, exodus32]),
 part('spirit-defend', spirit, [4], 'Answer a neighbor', 'A neighbor who is a Latter-day Saint tells you the Father has a body. Then he asks, “And didn’t God have a body in Jesus?” Answer both parts kindly, starting from “God is a Spirit.”', 'attributes-show', [john424, deut415, john114]),

 // Chapter 2. Form: God / human contrast, then each attribute turned to Christ.
 show('attributes-show', attributes, 'What only God can say', [
  'You needed someone to bring you into the world. You forget things. You run out of strength. You can only be in one place. You change. Now listen to what Scripture says about God.',
  'He depends on nothing: “from everlasting to everlasting, thou art God.” That is aseity (ay-SEE-ih-tee). He knows everything: omniscience. He has all power: omnipotence. He is fully present everywhere at once: omnipresence. He does not change: immutability. No creature shares these. They belong to God alone.'
 ], ofGod, 'attributes-jesus', [
  from('OG.2.2.18', 'aseity, omniscience, omnipotence, omnipresence, immutability'),
  from('OG.2.2.18', 'each attribute belongs exclusively to God'),
  from('OG.2.2.18', 'distinguishes it from human limitations'),
  from('OG.2', 'he exists from and by himself, dependent on nothing'),
  from('OG.2', 'God is fully present everywhere simultaneously'),
  from('OG.2', 'God does not change in his nature, character, or eternal purposes')
 ]),
 show('attributes-jesus', attributes, 'Now look at Jesus', [
  'Take those same attributes to the New Testament. In Christ are hid “all the treasures of wisdom and knowledge.” All things were created “by him, and for him.” And he promises to be in the midst wherever two or three gather in his name.',
  'Paul then gathers everything into one sentence: “in him dwelleth all the fulness of the Godhead bodily.” All the fulness leaves nothing out. The God who depends on nothing and does not change is fully present in Jesus. His deity is not borrowed and not second place.',
  'But Jesus also got tired, and he said the Son did not know the hour. Those moments are real. He is truly human, and as a man he knew human limits. He is also truly God, and his divine nature did not change. That is one Jesus, fully God and fully man, not two persons.'
 ], [...ofJesus, john46, mark1332], 'attributes-guide-limits', [
  from('OG.2.2.18', 'Omniscience: "In whom are hid all the treasures of wisdom and knowledge" (Col. 2:3)'),
  from('OG.2.2.18', 'Omnipotence: "All things were created by him and for him" (Col. 1:16)'),
  from('OG.2.2.18', 'Omnipresence: Jesus is present wherever two or three are gathered (Matt. 18:20)'),
  from('OG.2.2.18', 'all five attributes are gathered into the one affirmation that all the fullness of the Godhead dwells bodily in Jesus'),
  from('OG.2.2.18', 'his full deity rather than derivative or secondary divine status'),
  from('OG.2', 'the divine nature did not change at the incarnation'),
  from('OG.2.2.18', 'explaining the dual nature principle without creating two persons'),
  from('OG.8.3.18', 'John 4:6 (tired), Mark 13:32 (did not know the hour)'),
  from('OG.10.1.18', 'that Jesus is fully divine and fully human')
 ]),
 match('attributes-guide-limits', attributes, 'God is not like us here', 'Match each human limit to what Scripture says about God.', [
  { id: 'born', label: 'We had a beginning, and we depend on others to live.', answer: 'aseity', explanation: 'Aseity: God exists from himself and depends on nothing (Psalm 90:2).' },
  { id: 'learn', label: 'We have to learn, and we miss things.', answer: 'omniscience', explanation: 'Omniscience: “there is no searching of his understanding” (Isaiah 40:28).' },
  { id: 'weak', label: 'Our strength runs out.', answer: 'omnipotence', explanation: 'Omnipotence: “the Lord God omnipotent reigneth” (Revelation 19:6).' },
  { id: 'one-place', label: 'We can only be in one place at a time.', answer: 'omnipresence', explanation: 'Omnipresence: “Do not I fill heaven and earth?” (Jeremiah 23:24).' },
  { id: 'shift', label: 'We change over the years.', answer: 'immutability', explanation: 'Immutability: “I am the LORD, I change not” (Malachi 3:6).' }
 ], [
  { id: 'immutability', label: 'Immutability · Malachi 3:6' },
  { id: 'omnipresence', label: 'Omnipresence · Jeremiah 23:24' },
  { id: 'aseity', label: 'Aseity · Psalm 90:2' },
  { id: 'omnipotence', label: 'Omnipotence · Revelation 19:6' },
  { id: 'omniscience', label: 'Omniscience · Isaiah 40:28' }
 ], 'attributes-guide-hour', [
  from('OG.2.2.18', 'distinguishes it from human limitations'),
  from('OG.2.2.18', 'attribute by attribute, verse by verse')
 ], 'God and us'),
 reason('attributes-guide-hour', attributes, 'Tired at the well', 'A fictional reader says: “John 4:6 says Jesus was wearied with his journey. Almighty God never gets tired, so Jesus cannot be fully God.”', {
  claimPrompt: 'Does his tiredness show that Jesus is not fully God?',
  claims: [
   { id: 'yes', label: 'Yes. Someone who gets tired cannot be fully God.', feedback: 'This hears only his humanity. Colossians 2:9 says all the fulness of the Godhead dwells in him bodily.' },
   { id: 'no', label: 'No. It shows he is truly human; it does not cancel his deity.', feedback: 'Right. Both are true of the one Jesus.' }
  ],
  reasonPrompt: 'Which reason best supports your answer?',
  reasons: [
   { id: 'pretend', label: 'He was not really tired; he only appeared to be.', feedback: 'John 4:6 says he was wearied. His humanity is real.' },
   { id: 'two', label: 'One person got tired while a different divine person did not.', feedback: 'That makes two persons. There is one Jesus, both God and man.' },
   { id: 'dual', label: 'As a man he knew real human limits; in his divine nature he is not limited. He is one Jesus.', feedback: 'This keeps his humanity real, his deity full, and Jesus one.' }
  ],
  answer: { claim: 'no', reason: 'dual' }
 }, 'attributes-try', [
  from('OG.2.2.18', 'Jesus\'s human limitations (he grew tired, didn\'t know the hour) contradict his omniscience/omnipotence'),
  from('OG.2.2.18', 'without creating two persons')
 ]),
 part('attributes-try', attributes, [1, 2], 'Name all five', 'Name the five attributes that belong to God alone. For each one, give a verse, say what it means, and say how we are different.', 'attributes-apply', ofGod),
 part('attributes-apply', attributes, [3], 'Show them in Jesus', 'Show from the New Testament that each of the five belongs to Jesus too. How does Colossians 2:9 bring them together?', 'attributes-defend', ofJesus),
 part('attributes-defend', attributes, [4], 'Answer a hard question', 'A coworker says, “Jesus didn’t know the hour, so he can’t be all-knowing God.” How would you answer, without making Jesus two persons?', 'complete', [mark1332, john46, col23, col29]),
 { id: 'complete', type: 'complete', stageId: 'mastery', title: 'God is a Spirit, and all his fulness is in Jesus.' }
];

// Same shape and rules as og1Misconceptions.js: each entry is a claim the
// standard itself names, with the standard's words quoted verbatim.
const misconception = (id, standardId, label, description, text) => ({ id: `${standardId}:${id}`, standardIds: [standardId], label, description, source: { standardId, text } });
const misconceptions = [
 misconception('god-has-a-body', spirit.id, 'God imagined with a body', 'Claims that God the Father has a physical body or a human-like form.', 'they imagine a large glowing human'),
 misconception('god-has-parts', spirit.id, 'God divided into parts', 'Claims that God is composed of parts or can be divided.', 'God cannot be divided into parts'),
 misconception('incarnation-as-transformation', spirit.id, 'Incarnation as transformation', 'Claims that God stopped being Spirit or changed into a man, rather than taking on human nature.', 'a genuine assumption of human nature by an immaterial God (not a transformation)'),
 misconception('derivative-deity', attributes.id, 'Jesus’ deity as secondary', 'Claims that Jesus has a lesser, borrowed or secondary divine status.', 'his full deity rather than derivative or secondary divine status'),
 misconception('limits-cancel-deity', attributes.id, 'Human limits cancel his deity', 'Claims that Jesus’ tiredness or not knowing the hour proves he is not omniscient or omnipotent God.', 'Jesus\'s human limitations (he grew tired, didn\'t know the hour) contradict his omniscience/omnipotence'),
 misconception('two-persons', attributes.id, 'Two natures as two persons', 'Explains Jesus’ human limits by making him two persons.', 'without creating two persons')
];

const coveredStandards = [spirit, attributes];
const knowledge = coveredStandards.flatMap(s => s.evidence.map(e => ({ id: `${s.id}:evidence-${e.level}`, title: `${s.title}: ${e.label}`, description: e.text })));
// Order the moves the way a learner meets them.
const orderedMoves = [];
for (let id = 'spirit-show'; id;) {
 const move = instructionalMoves.find(m => m.id === id);
 orderedMoves.push(move);
 id = move.next?.continue || move.next?.strong;
}

export default {
 ...base,
 draft: true,
 standardId: 'OG.2.LESSON.18',
 standardTitle: 'God is a Spirit',
 lessonFormat: 'teacher-led',
 curriculumVersion: 1,
 coveredStandards,
 lessonChapters: [
  { standardId: spirit.id, title: 'God is a Spirit', question: 'If God is a Spirit, what is he like?', anchor: 'John 4:24; Deuteronomy 4:15' },
  { standardId: attributes.id, title: 'What belongs to God alone', question: 'What is true of God, and not of us, and is it true of Jesus?', anchor: 'Psalm 90:2; Colossians 2:9' }
 ],
 instructionalMoves: orderedMoves,
 sourceDomain: domain,
 presets: Object.fromEntries(Object.entries(base.presets).map(([id, p]) => [id, { ...p, currentMoveId: 'spirit-show', currentStageId: 'truth' }])),
 brain: {
  ...base.brain,
  essentialQuestion: 'If God is a Spirit, what is he like, and how has he made himself known?',
  masteryTarget: coveredStandards.map(s => s.statement).join('\n'),
  requiredKnowledge: knowledge,
  evidenceOfUnderstanding: knowledge,
  requiredScripture: [john424, deut415, ...ofGod, ...ofJesus],
  misconceptions
 }
};
