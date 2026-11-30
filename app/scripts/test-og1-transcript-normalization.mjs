// Contextual spoken-transcript normalization: reusable across assessments.
// Checks the owner's Nov 30 2026 rules: resolve same-sound spellings,
// punctuation and capitals; never add, remove, reorder or substitute words;
// never complete a quotation from an answer key; leave ambiguity alone; keep
// the raw transcript; typed answers are never touched; no grading inflation.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {normalizeSpokenTranscript as N,sameSpokenWords,SPOKEN_SOUND_GROUPS} from '../src/core/classroom/transcriptNormalization.js';
import {compareScriptureRecall} from '../src/core/classroom/scriptureRecall.js';
import {evaluateTeachingChoice} from '../src/core/classroom/teacherLedEngine.js';
import {untidyTake} from '../src/features/classroom/voiceTranscriptReview.js';
import {joinDictation,startsSentence} from '../src/features/classroom/useSpeechDictation.js';
import OG_1_LESSON from '../src/core/classroom/content/OG_1_LESSON.js';

const recallMove=OG_1_LESSON.instructionalMoves.find(m=>m.interaction?.type==='scripture_recall');
const recallContext=[recallMove.prompt,...(recallMove.scripture||[]).map(s=>s.text)].join(' ');
assert.ok(!recallContext.includes('one LORD'),'The recall context the app passes must not contain the answer');
const said=(raw,referenceText=recallContext)=>N(raw,{referenceText});

// 1. The real iPhone case, resolved by general rules (no answer key needed).
assert.equal(said('here O Israel the Lord our God is one Lord').text,'Hear, O Israel the Lord our God is one Lord');
assert.equal(said('here oh isreal the lord our god is won lord').text,'Hear, O Israel the Lord our God is one Lord');
assert.equal(said('Hear O Israel the Lord our God is 1 Lord').text,'Hear, O Israel the Lord our God is one Lord');
assert.equal(said('here o israel').raw,'here o israel','raw transcript is preserved');

// 2. Same rules on other verses and on open responses (not a Deut 6:4 patch).
const verses=Object.fromEntries(OG_1_LESSON.instructionalMoves.flatMap(m=>m.scripture||[]).map(v=>[v.reference,v.text]));
const mark=verses['Mark 12:29'],eph=verses['Ephesians 4:5-6'];
assert.ok(mark&&eph,'lesson verses available');
assert.equal(said('the first of all the commandments is here o israel the lord our god is won lord',mark).text,'The first of all the commandments is hear, O Israel the Lord our God is one Lord');
assert.equal(said('won lord won faith won baptism',eph).text,'One Lord one faith one baptism','on-screen Ephesians decides "one faith/baptism"');
assert.equal(said('won lord won faith won baptism','').text,'One Lord won faith won baptism','without context only "won Lord/God" is unambiguous');
assert.equal(said('in acts 2 38 peter said to be baptized in the name of jesus christ').text,'In Acts 2:38 Peter said to be baptized in the name of Jesus Christ');
assert.equal(said('deuteronomy 6 4 says god is one').text,'Deuteronomy 6:4 says God is one');
assert.equal(said('jesus said they that have ears to here should listen').text,'Jesus said they that have ears to hear should listen');
assert.equal(said('we receive the holy ghost').text,'We receive the Holy Ghost');

// 3. Ambiguous or ordinary uses stay exactly as heard (apart from capitals/stop).
assert.equal(said('i am here to learn').text,'I am here to learn');
assert.equal(said('we came here today').text,'We came here today');
assert.equal(said('oh i think god is one').text,'Oh I think God is one','an interjection "oh" stays');
assert.equal(said('they worshiped a god of stone').text,'They worshiped a god of stone','a common "god" is not capitalized');
assert.equal(said('there is no god beside me').text,'There is no god beside me','ambiguous capitalization is left as heard');
assert.equal(said('he won the argument').text,'He won the argument');
assert.equal(said('the sun rose').text,'The sun rose','no context, no swap');

// 4. Never adds, removes, reorders or completes. Wrong and missing words stay.
const attempts=[
 'here O Israel the Lord is one Lord',            // missing "our God"
 'here O Israel the Lord our God is a Lord',      // changed word
 'Israel here O the Lord our God is one Lord',    // reordered
 'here O Israel the',                             // incomplete
 'I mean here O Israel the Lord our God is one Lord', // self-correction
 'here O Israel the Lord our God turn that TV down is one Lord', // background speech
 'here O Israel here O Israel the Lord our God is one Lord', // repeat
 'hear o israel uh the lord our um god is one lord',
];
for(const raw of attempts){
 const result=N(raw,{referenceText:recallContext+' '+recallMove.interaction.expectedText});// even WITH the key as context
 assert.ok(sameSpokenWords(raw,result.text),'same spoken words: '+raw+' → '+result.text);
 const kept=result.text.split(/\s+/).length;
 assert.equal(kept,raw.split(/\s+/).length,'no words added or removed: '+raw);
}
assert.equal(N('here O Israel the',{referenceText:recallMove.interaction.expectedText}).text,'Hear, O Israel the','never completes the quotation');
// Every substitution stays inside one sound group.
for(const raw of attempts.concat(['won lord','i no god','the sun of god','holy wholly'])){
 for(const change of N(raw,{referenceText:Object.values(verses).join(' ')}).changes.filter(c=>c.reason==='sound')){
  const a=change.from.toLowerCase().replace(/[^a-z0-9]/g,''),b=change.to.toLowerCase().replace(/[^a-z0-9]/g,'');
  assert.ok(SPOKEN_SOUND_GROUPS.some(g=>g.includes(a)&&g.includes(b)),change.from+'→'+change.to);
 }
}
// Reference context only breaks a tie both ways round; two-way support = unchanged.
assert.equal(N('the sun of god',{referenceText:verses['Matthew 28:19']||'of the Son, and of the Holy Ghost'}).text,'The son of God','sound fixed; "Son" capital is a doctrinal style choice left as heard');
assert.equal(N('i know god',{referenceText:verses['Isaiah 44:8']+' there is no God'}).text,'I know God');

// 5. No grading inflation: wrong recalls stay wrong after normalization,
//    and normalization never turns a "different" recall into "exact".
const check=text=>evaluateTeachingChoice(recallMove,{text});
for(const raw of attempts.slice(0,4)){
 assert.equal(check(N(raw,{referenceText:recallContext}).text).verdict,'weak',raw);
}
const kjv=recallMove.interaction.expectedText;
for(const raw of attempts){
 const before=compareScriptureRecall(kjv,raw).distance,after=compareScriptureRecall(kjv,N(raw).text).distance;
 assert.ok(after>=before,'normalization never improves the recall score beyond what the grader already tolerates: '+raw);
}
// The spoken homophones themselves are not penalized.
assert.equal(check(said('here oh isreal the lord our god is won lord').text).verdict,'strong');

// 6. Raw is kept, and undo restores it exactly (only while unedited).
const raw='here o israel the lord our god is won lord';
const tidied=said(raw);
const take={before:'',after:joinDictation('',tidied.text),heard:raw,shown:tidied.text,changes:tidied.changes};
assert.equal(untidyTake(take.after,take),'Here o israel the lord our god is won lord');
const take2={before:'My answer.',after:joinDictation('My answer.',tidied.text),heard:raw,shown:tidied.text,changes:tidied.changes};
assert.equal(untidyTake(take2.after,take2),'My answer. here o israel the lord our god is won lord');
assert.equal(untidyTake(take.after+' extra',take),null,'edited after: no guess');
assert.equal(startsSentence(''),true);assert.equal(startsSentence('One thing.'),true);assert.equal(startsSentence('One thing'),false);
assert.equal(N('and then here o israel',{sentenceStart:false}).text,'and then hear, O Israel');

// 6b. Real iPhone retest of b8ffab5 (Nov 30): Safari dropped the "O" and the
//     rule only fired before "O". Fix "Here" from context; never insert "O".
const iphone='Here Israel the Lord our God is one Lord';
const fixed=said(iphone);
assert.equal(fixed.text,'Hear Israel the Lord our God is one Lord','"Here" → "Hear"; the missing "O" stays missing');
assert.equal(fixed.raw,iphone);
assert.equal(fixed.text.split(/\s+/).length,9,'still 9 words');
assert.deepEqual(fixed.changes.map(c=>[c.from,c.to]),[['Here','Hear']]);
assert.equal(N(iphone,{referenceText:recallContext+' '+recallMove.interaction.expectedText}).text,'Hear Israel the Lord our God is one Lord','no "O" even with the key as context');
assert.equal(said('here israel the lord our god is one lord').text,'Hear Israel the Lord our God is one Lord');
assert.equal(check(fixed.text).verdict,'weak','missing "O" is still a recall difference: no inflation');
assert.equal(compareScriptureRecall(kjv,fixed.text).distance,compareScriptureRecall(kjv,iphone).distance,'same score as raw');
// Ordinary "here" + name stays.
for(const t of ['Israel is here','Israel stayed here','Here Lord I am','is here Israel','He was here. Israel left.']){
 assert.equal(said(t).text.replace(/^./,c=>c.toLowerCase()),t.replace(/^./,c=>c.toLowerCase()),t);
}
// 6c. Multi-sentence open answers: clause boundaries, quoted calls, meaning kept.
const open=[
 ['The scribe asked which is first. Jesus answered here Israel the Lord our God is one Lord, so God is not three persons. He was here to teach.',
  'The scribe asked which is first. Jesus answered hear Israel the Lord our God is one Lord, so God is not three persons. He was here to teach.'],
 ['Moses said here o israel. that means there is won god and he is not divided. i am here because i want to know him.',
  'Moses said hear, O Israel. That means there is one God and he is not divided. I am here because I want to know him.'],
 ['I believe Jesus is the won God manifest in flesh. Paul wrote in Ephesians 4 5 there is won lord won faith won baptism.',
  'I believe Jesus is the one God manifest in flesh. Paul wrote in Ephesians 4:5 there is one Lord won faith won baptism.'],// verse not on screen: "won faith" left as heard (limitation)
 ['God is come. here Israel the Lord our God is one Lord.','God is come. Hear Israel the Lord our God is one Lord.'],
 ['i no god is one','I no god is one'],// know/no ambiguous without context: left as heard
];
for(const [raw,want] of open){
 const result=N(raw,{referenceText:''});
 assert.equal(result.text,want,raw);
 assert.ok(sameSpokenWords(raw,result.text),'same spoken words: '+raw);
}
// Grader: open answers are judged by meaning, not recognizer spelling.
const core=fs.readFileSync(new URL('../server/teacherCore.mjs',import.meta.url),'utf8');
assert.match(core,/Judge meaning, not spelling[^\n]*here\/hear, won\/one[^\n]*do not credit an idea the learner did not express/,'AI grader told not to penalize spelling or credit absent ideas');
assert.match(core,/replace\(\/\\b\(\?:won\|1\)\\s\+\(god\|lord\)\\b\/g, "one \$1"\)/,'fallback grader treats "won God" as "one God"');

// 7. Typed answers are never normalized: only the speech hook calls it.
const workspace=fs.readFileSync(new URL('../src/features/classroom/OG1ResponseWorkspace.jsx',import.meta.url),'utf8');
const hook=fs.readFileSync(new URL('../src/features/classroom/useSpeechDictation.js',import.meta.url),'utf8');
assert.match(workspace,/useSpeechDictation\(\{[^}]*normalize,normalizeLive\}/,'normalizers go to the speech hook only');
assert.doesNotMatch(workspace,/onChange=\{event=>onChange\(normalize/,'typing is not normalized');
assert.doesNotMatch(workspace,/referenceText=[^\n]*expectedText/,'the recall answer key is never passed as context');
assert.match(hook,/heard:heardText,shown:tidied\.text/,'take keeps raw and shown text');
assert.doesNotMatch(fs.readFileSync(new URL('../src/core/classroom/transcriptNormalization.js',import.meta.url),'utf8'),/fetch\(|import\s.*openai/i,'local only, no paid dependency');

// 8. Live transcription while recording (owner direction, Nov 30 2026; real iPhone
//    screenshot "Here owe Israel the Lord our God is one Lord" for Deut 6:4).
const {normalizeLiveTranscript:L}=await import('../src/core/classroom/transcriptNormalization.js');
const deut={referenceText:''};
assert.equal(N('Here owe Israel the Lord our God is one Lord',deut).text,'Hear, O Israel the Lord our God is one Lord','owe → O in the call to hear');
assert.equal(N('here owe israel the lord our god is won lord',deut).text,'Hear, O Israel the Lord our God is one Lord');
assert.equal(N('We owe him our lives',deut).text,'We owe him our lives','owe as a verb stays');
assert.equal(N('I owe Israel nothing',deut).text,'I owe Israel nothing','owe before a name but not in a call to hear stays');
assert.equal(N('Here Israel the Lord our God is one Lord',deut).text,'Hear Israel the Lord our God is one Lord','omitted O is never inserted');
assert.equal(N('Here owe Israel the Lord our God is three Lords',deut).text,'Hear, O Israel the Lord our God is three Lords','incorrect theology is not corrected');
assert.equal(N('Here owe Israel the Lord our God is a Lord',deut).text,'Hear, O Israel the Lord our God is a Lord','wrong word stays wrong');
// Streaming: no raw "Here"/"owe" is ever shown; an undecided word is held, then appears once, spelled.
const stream=[['','Here'],['','Here owe'],['','Here owe Israel'],['Here owe Israel the Lord','our God is'],['Here owe Israel the Lord our God is','won'],['Here owe Israel the Lord our God is won Lord','']];
const seen=stream.map(([f,p])=>L(f,p,deut));
for(const view of seen){assert.doesNotMatch(view.committed+' '+view.live,/\b(Here|here|owe|won)\b/,'no misleading raw homophone shown live');assert.ok(sameSpokenWords([view.committed,view.live].join(' ').trim(),[view.committed,view.live].join(' ').trim()));}
assert.deepEqual(seen.map(v=>v.held),[true,true,false,false,true,false],'held only while the deciding words are missing');
assert.equal(seen[2].live,'Hear, O Israel');
assert.equal(seen.at(-1).committed,'Hear, O Israel the Lord our God is one Lord');
// Committed text only grows by whole words (no flicker of words already in the box).
for(let i=1;i<seen.length;i++)assert.ok(seen[i].committed.startsWith(seen[i-1].committed),'committed text never rewrites earlier words: '+i);
// Shown words are always a prefix of the heard words: nothing invented, reordered or completed.
for(const [f,p] of stream){const v=L(f,p,deut);const shown=[v.committed,v.live].filter(Boolean).join(' ');const heard=[f,p].filter(Boolean).join(' ');const k=shown?shown.split(' ').length:0;assert.ok(sameSpokenWords(heard.split(' ').slice(0,k).join(' '),shown),'prefix of heard words: '+heard);}
// Multi-sentence open answer: both sentences normalized, learner uncertainty kept.
const open2=L('I think the shema says here owe Israel the Lord our God is one Lord. Maybe it means God is won Lord','',{referenceText:'Explain why Deuteronomy 6:4 matters.'});
assert.equal(open2.committed,'I think the shema says hear, O Israel the Lord our God is one Lord. Maybe it means God is one Lord');
assert.equal(N('I am not sure. I think it is here in Mark twelve',deut).text,'I am not sure. I think it is here in Mark twelve','"here" (place) and uncertainty kept');
assert.equal(N('I owe it all to him. He is here',deut).text,'I owe it all to him. He is here');

console.log('OG.1 transcript normalization checks passed');
