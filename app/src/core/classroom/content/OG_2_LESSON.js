// DRAFT (issue #165): OG.2 without OG.2.3.18 (OG.2.1, 2.2, 2.4 and 2.5).
// Not registered in classroomContentRegistry.js, so no learner can open it.
// OG.2.3 waits for the rest of its Level 4 text, which is cut off in og.json.
// Its chapter belongs between attributes-defend and sovereignty-show.
//
// Every teaching move carries `trace`: the approved standard text it rests on,
// quoted verbatim. scripts/test-og2-lesson.mjs fails if a trace is no longer in
// the standards, or if any Scripture here differs from the app's KJV text.
import { curriculumContentRegistry, CURRICULUM_STUDIES } from './curriculumContent.js';
import { discussionCriterion } from '../answerGuidance.js';

export const OG2_STANDARD_IDS = Object.freeze(['OG.2.1.18', 'OG.2.2.18', 'OG.2.4.18', 'OG.2.5.18']);
// Signature of the standards text these chapters were written from. If a
// standard is revised, the test fails and the chapter needs to be reviewed.
export const OG2_WRITTEN_FROM = Object.freeze({ 'OG.2.1.18': '1b33964d', 'OG.2.2.18': '775b0725', 'OG.2.4.18': 'e4129dbc', 'OG.2.5.18': 'dba05c2a' });

const study = CURRICULUM_STUDIES.find(s => s.id === 'OG');
const domain = study.domains.find(d => d.id === 'OG.2');
const [spirit, attributes, sovereignty, theophanies] = OG2_STANDARD_IDS.map(id => study.standards.find(s => s.id === id));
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
const acts223 = verse('Acts 2:23', 'Him, being delivered by the determinate counsel and foreknowledge of God, ye have taken, and by wicked hands have crucified and slain:', 'KJV. Peter, preaching about Jesus on the day of Pentecost.');
const acts237 = verse('Acts 2:37', 'Men and brethren, what shall we do?', 'KJV excerpt. The crowd’s question when they heard Peter.');
const acts238 = verse('Acts 2:38', 'Repent, and be baptized every one of you in the name of Jesus Christ for the remission of sins, and ye shall receive the gift of the Holy Ghost.', 'KJV excerpt. Peter’s answer.');
const eph28 = verse('Ephesians 2:8', 'For by grace are ye saved through faith; and that not of yourselves: it is the gift of God:', 'KJV. Salvation begins with God’s grace.');
const john118 = verse('John 1:18', 'No man hath seen God at any time; the only begotten Son, which is in the bosom of the Father, he hath declared him.', 'KJV. “Declared” means made known.');
const tim117 = verse('1 Timothy 1:17', 'Now unto the King eternal, immortal, invisible, the only wise God, be honour and glory for ever and ever. Amen.', 'KJV.');
const col115 = verse('Colossians 1:15', 'Who is the image of the invisible God,', 'KJV excerpt. Said of Christ.');
const gen181 = verse('Genesis 18:1', 'And the LORD appeared unto him in the plains of Mamre:', 'KJV excerpt. God appears to Abraham.');
const isaiah61 = verse('Isaiah 6:1', 'I saw also the Lord sitting upon a throne, high and lifted up,', 'KJV excerpt. Isaiah’s vision.');
const exodus36 = verse('Exodus 3:6', 'I am the God of thy father, the God of Abraham, the God of Isaac, and the God of Jacob.', 'KJV excerpt. The one speaking from the bush says who he is.');
const exodus1321 = verse('Exodus 13:21', 'And the LORD went before them by day in a pillar of a cloud, to lead them the way; and by night in a pillar of fire, to give them light;', 'KJV excerpt. The pillar of fire.');
const exodus4034 = verse('Exodus 40:34', 'Then a cloud covered the tent of the congregation, and the glory of the LORD filled the tabernacle.', 'KJV. The glory in the tabernacle.');
const ezekiel128 = verse('Ezekiel 1:28', 'This was the appearance of the likeness of the glory of the LORD.', 'KJV excerpt. Ezekiel’s vision. Notice “appearance” and “likeness.”');
const john149 = verse('John 14:9', 'he that hath seen me hath seen the Father;', 'KJV excerpt. Jesus answers Philip.');
const tim316 = verse('1 Timothy 3:16', 'God was manifest in the flesh,', 'KJV excerpt. “Manifest” means shown openly.');
const trajectory = [exodus32, exodus1321, exodus4034, ezekiel128, john114];
const ofGod = [psalm902, isaiah4028, rev196, jer2324, mal36];
const ofJesus = [col23, col116, matt1820, col119, col29];

// Why each verse in the OG.2.4 and OG.2.5 chapters is here. 'cited': the
// chapter's own standard cites it. 'named': it is where an appearance or image
// the standard names is found. 'supplementary': another approved standard cites
// it for the point made here; it is never required evidence.
export const OG2_VERSE_SUPPORT = Object.freeze({
 'Acts 2:23': { role: 'cited', ...from('OG.2.4.18', 'Acts 2:23 is the paradigm text') },
 'Acts 2:37': { role: 'supplementary', ...from('NB.4', 'Acts 2:37–38') },
 'Acts 2:38': { role: 'supplementary', ...from('NB.4', 'Acts 2:37–38') },
 'Ephesians 2:8': { role: 'supplementary', ...from('NB.15.2.18', 'Ephesians 2:8–9') },
 'John 1:18': { role: 'cited', ...from('OG.2.5.18', 'John 1:18') },
 '1 Timothy 1:17': { role: 'cited', ...from('OG.2.5.18', '1 Tim. 1:17') },
 'Colossians 1:15': { role: 'cited', ...from('OG.2.5.18', 'Col. 1:15') },
 'Genesis 18:1': { role: 'named', ...from('OG.2.5.18', 'appeared visibly to Abraham') },
 'Isaiah 6:1': { role: 'named', ...from('OG.2.5.18', 'Abraham, Moses, Isaiah, and Ezekiel') },
 'Exodus 3:2': { role: 'named', ...from('OG.2.5.18', 'the burning bush') },
 'Exodus 3:6': { role: 'named', ...from('OG.2.5.18', 'the burning bush') },
 'Exodus 13:21': { role: 'named', ...from('OG.2.5.18', 'the pillar of fire') },
 'Exodus 40:34': { role: 'named', ...from('OG.2.5.18', 'the glory in the tabernacle') },
 'Ezekiel 1:28': { role: 'named', ...from('OG.2.5.18', 'Ezekiel\'s vision') },
 'John 1:14': { role: 'supplementary', ...from('OG.7.2.18', 'reinforces Col. 2:9 and John 1:14') },
 '1 Timothy 3:16': { role: 'supplementary', ...from('OG.7.2.18', '"God was manifest in the flesh" means God himself') },
 'John 14:9': { role: 'supplementary', ...from('OG.7.3.18', 'he himself is the personal disclosure of the Father') }
});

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
 part('attributes-defend', attributes, [4], 'Answer a hard question', 'A coworker says, “Jesus didn’t know the hour, so he can’t be all-knowing God.” How would you answer, without making Jesus two persons?', 'sovereignty-show', [mark1332, john46, col23, col29]),

 // Chapter 4 of the full lesson. Form: one-sentence study of Acts 2:23.
 // The plain meanings of “determinate counsel” and “foreknowledge” are reading
 // aids: OG.2.4 asks for them but gives no definition. Pending owner clearance.
 show('sovereignty-show', sovereignty, 'One sentence, two truths', [
  'Who was responsible for the cross? Peter answers in one sentence, and he says two things. Read Acts 2:23 slowly and listen for both.',
  'First, Jesus was “delivered by the determinate counsel and foreknowledge of God.” Determinate counsel means God’s settled plan. Foreknowledge means God knew beforehand. The cross did not catch God off guard. He is sovereign: he rules over creation, history, and redemption.',
  'Second, “ye have taken, and by wicked hands have crucified and slain.” God’s plan did not make their hands clean. They chose, and they were guilty.',
  'Peter does not stop to explain how both can be true, and we do not have to either. He says both in the same breath. So hold on to both, and do not let go of one to make the other easier.'
 ], [acts223], 'sovereignty-salvation', [
  from('OG.2.4.18', 'Teach this with Acts 2:23 at the center'),
  from('OG.2.4.18', 'his control over all creation, history, and redemption'),
  from('OG.2.4.18', 'yet wicked hands crucified him — both divine sovereignty and human guilt are fully affirmed in the same sentence'),
  from('OG.2.4.18', 'does not need to resolve the philosophical problem but must be able to hold both truths scripturally'),
  from('OG.2.4.18', 'without collapsing either side into the other')
 ]),
 show('sovereignty-salvation', sovereignty, 'What shall we do?', [
  'Keep reading in Acts 2. The crowd is cut to the heart and asks, “What shall we do?” Peter does not say, “Nothing. God has already decided.” He tells them to repent and be baptized in the name of Jesus Christ, and he gives them God’s promise of the Holy Ghost.',
  'Here are both truths again. Grace comes first. Salvation rests on God’s sovereign grace, not on anything we earned: “it is the gift of God.” And our response is truly required: repentance, faith, and obedience. Responding does not earn the gift. It is how we receive it.'
 ], [acts237, acts238, eph28], 'sovereignty-guide-sides', [
  from('OG.2.4.18', 'God\'s sovereign grace is the ground of salvation, human response (repentance, faith, obedience) is the required condition'),
  from('NB.9.2.18', 'obedient response does not compete with grace but belongs to the way grace is received')
 ]),
 match('sovereignty-guide-sides', sovereignty, 'Did one side go missing?', 'These are fictional statements. Does each one hold both truths, or has one been dropped?', [
  { id: 'fate', label: '“Whatever I do was going to happen anyway, so it isn’t really my fault.”', answer: 'no-human', explanation: 'This is fatalism. In Acts 2:23, God’s plan did not excuse the “wicked hands.”' },
  { id: 'plan-b', label: '“The cross was a tragedy God did not see coming.”', answer: 'no-god', explanation: 'Acts 2:23 says Jesus was delivered by God’s settled plan and foreknowledge.' },
  { id: 'both-cross', label: '“God planned to save us through the cross, and the men who crucified Jesus were guilty.”', answer: 'both', explanation: 'This says both things Acts 2:23 says.' },
  { id: 'wait', label: '“If God wants me saved, he will do it. I don’t need to respond.”', answer: 'no-human', explanation: 'When the crowd asked what to do, Peter told them to repent and be baptized (Acts 2:38).' },
  { id: 'grace-response', label: '“God’s grace reached me first, and I had to answer him.”', answer: 'both', explanation: 'Grace is the ground of salvation. Our response is required.' }
 ], [{ id: 'no-human', label: 'Drops human responsibility' }, { id: 'both', label: 'Holds both truths' }, { id: 'no-god', label: 'Drops God’s sovereignty' }], 'sovereignty-guide-reason', [
  from('OG.2.4.18', 'This standard guards against fatalism on one side and an Arminian dismissal of sovereignty on the other'),
  from('OG.2.4.18', 'human response (repentance, faith, obedience) is the required condition')
 ], 'Two truths'),
 reason('sovereignty-guide-reason', sovereignty, 'Was it still their fault?', 'A fictional student says: “If God planned the cross, then the people who crucified Jesus did nothing wrong.”', {
  claimPrompt: 'Does Acts 2:23 support what the student says?',
  claims: [
   { id: 'yes', label: 'Yes. God’s plan takes away their guilt.', feedback: 'Read the second half of the verse. Peter still says “by wicked hands.”' },
   { id: 'no', label: 'No. They were guilty, and God’s plan stood.', feedback: 'Right. The verse says both.' }
  ],
  reasonPrompt: 'Which reason best supports your answer?',
  reasons: [
   { id: 'surprise', label: 'God had no plan for the cross; he only made use of it afterward.', feedback: 'That drops God’s sovereignty. Peter says “determinate counsel and foreknowledge.”' },
   { id: 'same-sentence', label: 'Peter names God’s settled plan and their wicked hands in the same sentence.', feedback: 'That is the evidence. Neither truth cancels the other.' },
   { id: 'solved', label: 'Philosophers have explained exactly how the two fit together.', feedback: 'Peter does not rest on an explanation like that. He says both are true.' }
  ],
  answer: { claim: 'no', reason: 'same-sentence' }
 }, 'sovereignty-try', [
  from('OG.2.4.18', 'both divine sovereignty and human guilt are fully affirmed in the same sentence'),
  from('OG.2.4.18', 'Resist the urge to resolve the tension philosophically')
 ]),
 part('sovereignty-try', sovereignty, [1, 2], 'Explain Acts 2:23', 'What two truths does Acts 2:23 hold together? Explain what “determinate counsel” and “foreknowledge” mean, and why the two truths do not cancel each other.', 'sovereignty-apply', [acts223]),
 part('sovereignty-apply', sovereignty, [3], 'What about being saved?', 'A friend asks, “Is being saved God’s doing, or do I have to do something?” Use both truths to answer. What is salvation built on, and what response is required?', 'sovereignty-defend', [acts223, acts237, acts238, eph28]),
 part('sovereignty-defend', sovereignty, [4], 'Two claims at the table', 'Two friends are talking. One makes a Calvinist claim: “God’s choosing means our response makes no real difference.” The other makes an Arminian claim: “Our freedom puts a limit on God’s control.” Answer each one fairly from Scripture. What do you hold on to that each claim lets go of?', 'theophanies-show', [acts223, acts238, eph28]),

 // Chapter 5 of the full lesson. Form: a scene to investigate, then a trajectory.
 show('theophanies-show', theophanies, 'Seen, yet never seen', [
  'Here is a puzzle. John writes, “No man hath seen God at any time.” Paul calls him “invisible.” Yet the LORD appeared to Abraham. Moses met him at a burning bush. Isaiah saw the Lord on a throne. Ezekiel saw a vision of glory. How can both be true?',
  'Remember where this lesson began: God is a Spirit. He has no form of his own to see. But he can take a visible form for a time and for a purpose. The Bible word for that kind of appearance is theophany (thee-OFF-uh-nee): God showing himself in a way people can see.',
  'Look at how carefully Ezekiel says it: “the appearance of the likeness of the glory of the LORD.” What he saw was real, but it was not all there is to God. A theophany is temporary, it shows only part, and it represents God without containing him.'
 ], [john118, tim117, gen181, exodus32, isaiah61, ezekiel128], 'theophanies-story', [
  from('OG.2.5.18', 'God is essentially invisible (1 Tim. 1:17; John 1:18; Col. 1:15)'),
  from('OG.2.5.18', 'The invisible God appeared visibly to Abraham, Moses, Isaiah, and Ezekiel — yet no one has seen God at any time (John 1:18)'),
  from('OG.2.5.18', 'theophanies are temporary, partial, and representational — God assuming a visible form for a specific purpose without being contained by it'),
  from('OG.4', 'A visible or perceptible manifestation of God to human beings')
 ]),
 show('theophanies-story', theophanies, 'Nearer and nearer', [
  'Now watch the story move. Fire in a bush, where God called one man. A pillar of fire, going ahead of his people. The glory, filling the tabernacle. Then Ezekiel’s vision of that glory. Each one points ahead.',
  'And then: “the Word was made flesh, and dwelt among us.” This is a different kind of event. God did not borrow a human form for an afternoon. He took on real human nature, permanently, in Jesus Christ.',
  'So who was appearing before Bethlehem? At the bush, the one speaking says, “I am the God of thy father, the God of Abraham.” That is the eternal God himself, not a second divine person. And it is the same God who “was manifest in the flesh.” That is why Jesus can tell Philip, “he that hath seen me hath seen the Father.”',
  'In fire, in cloud, in the glory, and finally, permanently, in flesh.'
 ], [exodus32, exodus36, exodus1321, exodus4034, ezekiel128, john114, col115, tim316, john149], 'theophanies-guide-kinds', [
  from('OG.2.5.18', 'the burning bush, the pillar of fire, the glory in the tabernacle, and Ezekiel\'s vision all anticipate the full, permanent self-disclosure in Jesus'),
  from('OG.2.5.18', 'a story of increasing divine nearness'),
  from('OG.2.5.18', 'God permanently assumed human nature in the person of Jesus Christ'),
  from('OG.2.5.18', 'these appearances were of the eternal God — not of a second divine person'),
  from('OG.7.2.18', 'God himself — not a divine representative or second person — took on human flesh'),
  from('OG.7.3.18', 'he himself is the personal disclosure of the Father'),
  from('OG.2.5.18', 'God appeared in fire, in cloud, in the glory — and finally, permanently, in flesh')
 ]),
 match('theophanies-guide-kinds', theophanies, 'For a time, or for good?', 'Sort each description. Is it true of a theophany, or of the incarnation?', [
  { id: 'bush', label: 'A bush burns with fire and is not consumed.', answer: 'theophany', explanation: 'God used this sign to call Moses. The fire was not God’s own form (Exodus 3:2).' },
  { id: 'flesh', label: 'God takes on real human nature.', answer: 'incarnation', explanation: '“And the Word was made flesh, and dwelt among us” (John 1:14).' },
  { id: 'ahead', label: 'It shows part, and it points ahead to something greater.', answer: 'theophany', explanation: 'Theophanies are partial, and they point forward to the incarnation.' },
  { id: 'stays', label: 'It is permanent.', answer: 'incarnation', explanation: 'The appearances came and went. God’s taking on human nature in Jesus is permanent.' },
  { id: 'likeness', label: 'Ezekiel sees “the appearance of the likeness” of God’s glory.', answer: 'theophany', explanation: 'It represents God without containing him (Ezekiel 1:28).' }
 ], [{ id: 'theophany', label: 'A theophany' }, { id: 'incarnation', label: 'The incarnation' }], 'theophanies-guide-who', [
  from('OG.2.5.18', 'temporary, partial, and representational'),
  from('OG.2.5.18', 'The incarnation is categorically different'),
  from('OG.2.5.18', 'Theophanies point forward to the incarnation as their fulfillment')
 ], 'For a time, or for good'),
 reason('theophanies-guide-who', theophanies, 'Who was in the bush?', 'A fictional reader says: “No one has seen God, but Moses met someone at the bush. So it must have been a second divine person, the Son, before he was born.”', {
  claimPrompt: 'Does the burning bush show a second divine person?',
  claims: [
   { id: 'yes', label: 'Yes. If it was seen, it cannot have been God himself.', feedback: 'God can take a visible form for a time. It shows his presence, not his actual form.' },
   { id: 'no', label: 'No. The eternal God made himself known there.', feedback: 'Right. The invisible God gave a visible sign of his presence.' }
  ],
  reasonPrompt: 'Which reason best supports your answer?',
  reasons: [
   { id: 'body', label: 'The fire was God’s permanent body.', feedback: 'God is a Spirit. The fire was a temporary sign.' },
   { id: 'nothing', label: 'Nothing really happened; Moses imagined it.', feedback: 'Exodus tells it as a real event. God really called Moses.' },
   { id: 'names-himself', label: 'The one speaking says, “I am the God of thy father, the God of Abraham.”', feedback: 'That is the evidence. He names himself as the one God of Israel (Exodus 3:6).' }
  ],
  answer: { claim: 'no', reason: 'names-himself' }
 }, 'theophanies-try', [
  from('OG.2.5.18', 'the claim that the OT theophanies prove a pre-existent Son'),
  from('OG.2.5.18', 'these appearances were of the eternal God — not of a second divine person'),
  from('OG.2.1.18', 'they were temporary, representational, not God\'s actual form')
 ]),
 part('theophanies-try', theophanies, [1, 2], 'Solve the puzzle', 'John 1:18 says no one has seen God, but God appeared to people in the Old Testament. What is a theophany, and why do these two facts not contradict each other?', 'theophanies-apply', [john118, tim117, ezekiel128]),
 part('theophanies-apply', theophanies, [3], 'Tell the story', 'Trace the story from the burning bush to Jesus. Include the pillar of fire, the glory in the tabernacle, and Ezekiel’s vision. How does each point ahead, and what is different about Jesus?', 'theophanies-defend', trajectory),
 part('theophanies-defend', theophanies, [4], 'Answer a careful reader', 'Someone in your study group says, “Those Old Testament appearances prove the Son already existed as a separate divine person.” How would you answer? Say who was appearing, and how the appearances were fulfilled.', 'complete', [exodus36, john118, john114, tim316]),
 { id: 'complete', type: 'complete', stageId: 'mastery', title: 'In fire, in cloud, in the glory, and finally, permanently, in flesh.' }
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
 misconception('two-persons', attributes.id, 'Two natures as two persons', 'Explains Jesus’ human limits by making him two persons.', 'without creating two persons'),
 misconception('fatalism', sovereignty.id, 'Fatalism', 'Claims that God’s plan removes human guilt or makes human response unnecessary.', 'This standard guards against fatalism on one side'),
 misconception('sovereignty-dismissed', sovereignty.id, 'God’s sovereignty dismissed', 'Claims that human freedom limits God’s control or that the cross was outside his plan.', 'the Arminian claim that human freedom limits divine sovereignty'),
 misconception('theophany-as-second-person', theophanies.id, 'Theophanies as a second divine person', 'Claims that the Old Testament appearances were a separate, pre-existent divine Son.', 'the claim that the OT theophanies prove a pre-existent Son'),
 misconception('theophany-same-as-incarnation', theophanies.id, 'Theophany and incarnation treated as the same', 'Treats the incarnation as one more temporary appearance rather than God permanently assuming human nature.', 'The incarnation is categorically different')
];

const coveredStandards = [spirit, attributes, sovereignty, theophanies];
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
  { standardId: attributes.id, title: 'What belongs to God alone', question: 'What is true of God, and not of us, and is it true of Jesus?', anchor: 'Psalm 90:2; Colossians 2:9' },
  { standardId: sovereignty.id, title: 'God rules, and we answer', question: 'If God is in control, do my choices still matter?', anchor: 'Acts 2:23' },
  { standardId: theophanies.id, title: 'Seen, yet never seen', question: 'If no one has seen God, whom did Moses and Isaiah meet?', anchor: 'John 1:18; John 1:14' }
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
  requiredScripture: [john424, deut415, ...ofGod, ...ofJesus, acts223, john118, tim117, col115],
  misconceptions
 }
};
