import { deepenOG1 } from './OG_1_deeper.js';
import { alignAuthoredOrRegenerate } from './standardsDrivenLesson.js';
import { curriculumContentRegistry, CURRICULUM_STUDIES } from './curriculumContent.js';
import { OG1_MISCONCEPTIONS } from './og1Misconceptions.js';
import { discussionCriterion } from '../answerGuidance.js';
const base = curriculumContentRegistry['OG.1.1.18'];
const study = CURRICULUM_STUDIES.find(s=>s.id==='OG');
const standards = study.standards.filter(s=>s.domain===1);
const domain = study.domains.find(d=>d.number===1);
const verse=(reference,text,note)=>({reference,text,note});
const shema=verse('Deuteronomy 6:4','Hear, O Israel: The LORD our God is one LORD.','KJV. Hear the confession before reasoning about its implications.');
const mark=verse('Mark 12:29','The first of all the commandments is, Hear, O Israel; The Lord our God is one Lord:','KJV. Jesus repeats Israel’s confession when answering about the first commandment.');
const isaiah=[
 verse('Isaiah 43:10','before me there was no God formed, neither shall there be after me.','KJV excerpt. The claim excludes a deity before or after the LORD.'),
 verse('Isaiah 44:6','I am the first, and I am the last; and beside me there is no God.','KJV excerpt. Eternity and exclusivity belong together.'),
 verse('Isaiah 44:8','Is there a God beside me? yea, there is no God; I know not any.','KJV excerpt. The question is answered by God himself.'),
 verse('Isaiah 45:5','I am the LORD, and there is none else, there is no God beside me:','KJV excerpt. This is more than a claim to first place.'),
 verse('Isaiah 45:22','Look unto me, and be ye saved, all the ends of the earth: for I am God, and there is none else.','KJV. The exclusive God calls all the earth to salvation.'),
 verse('Isaiah 46:9','for I am God, and there is none else; I am God, and there is none like me,','KJV excerpt. Remembering God’s works supports the confession.')];
const nt=[
 verse('1 Corinthians 8:4-6','there is none other God but one.','KJV excerpt from verse 4. Open the passage: Paul contrasts so-called gods with one God, the Father, and one Lord Jesus Christ.'),
 verse('Ephesians 4:5-6','One Lord, one faith, one baptism, One God and Father of all, who is above all, and through all, and in you all.','KJV. Paul places the confession in the unity of the church.'),
 verse('1 Timothy 2:5','For there is one God, and one mediator between God and men, the man Christ Jesus;','KJV. Notice both one God and the mediator’s real humanity.'),
 verse('James 2:19','Thou believest that there is one God; thou doest well: the devils also believe, and tremble.','KJV. A correct confession must also be lived; recognition alone is insufficient.')];
const incarnation=[verse('John 1:1','In the beginning was the Word, and the Word was with God, and the Word was God.','KJV. Read through verse 14: the Word became flesh.'),verse('Matthew 28:19','baptizing them in the name of the Father, and of the Son, and of the Holy Ghost:','KJV excerpt. Compare the command with Acts 2:38 in its full setting.'),verse('Acts 2:38','Repent, and be baptized every one of you in the name of Jesus Christ for the remission of sins,','KJV excerpt. Peter’s apostolic instruction names Jesus Christ.'),verse('Luke 22:42','Father, if thou be willing, remove this cup from me: nevertheless not my will, but thine, be done.','KJV. Jesus’ prayer is real; his humanity must not be erased.')];
const show=(id,title,teaching,scripture,next,visual,extra={})=>({id,type:'teach',stageId:'truth',phase:'Show me',title,teaching,scripture,next:{continue:next},visual,...extra});
const match=(id,title,prompt,items,options,next,standardId,extra={})=>({id,type:'scenario',stageId:'checkpoint',phase:'Guide me',title,prompt,teaching:['Make the connections yourself. After you check, we will look at the reasoning behind each connection. You can revise the ones that need another look.'],interaction:{type:'match',items,options},next:{strong:next,partial:id,weak:id},standardIds:[standardId],evidenceIds:[],...extra});
// Discussion rubric: criteria are the standard's evidence text verbatim; a
// criterion that asks for quotation gets the referenced-paraphrase note
// (answerGuidance.js). shema-recite stays an exact KJV recall check.
const attempt=(id,title,prompt,standard,next,scripture)=>({id,type:'free_response',stageId:'checkpoint',phase:'Let me try',title,prompt,teaching:['Answer in your own words. You can open the help drawer, but then it counts as a helped try; a fresh try without help shows you have it on your own.'],standardIds:[standard.id],assessmentCriteria:standard.evidence.map(e=>discussionCriterion(e.text)),evidenceIds:standard.evidence.map(e=>`${standard.id}:evidence-${e.level}`),scripture,next:{strong:next,partial:id,weak:id}});
// One short question per answer box (owner, Dec 12 2026: the five long
// essay prompts were too much for a phone). Each part is graded only on the
// standard's evidence levels it asks for; together the parts of a chapter
// still cover every level of that standard.
const part=(id,title,prompt,standard,levels,next,scripture)=>{
 const ev=standard.evidence.filter(e=>levels.includes(Number(e.level)));
 return {...attempt(id,title,prompt,standard,next,scripture),assessmentCriteria:ev.map(e=>discussionCriterion(e.text)),evidenceIds:ev.map(e=>`${standard.id}:evidence-${e.level}`)};
};
// Blueprint OG.1.1.18 — independent, non-AI KJV recall before exegesis.
// The verse is deliberately omitted from this move's scripture payload so it
// cannot appear on the screen while the learner is recalling it.
const shemaRecall={
 id:'shema-recite',type:'free_response',assessmentRole:'memory_recall',
 stageId:'checkpoint',phase:'Let me try',title:'Remember the confession',
 prompt:'Without looking at the verse, write Deuteronomy 6:4 from memory. Capitalization and punctuation do not count against you. You can review the KJV passage after checking your attempt.',
 teaching:['First recall the words of the confession. Understanding and defending its meaning is the next, separate activity.'],
 standardIds:[standards[0].id],assessmentCriteria:[standards[0].evidence[0].text],
 evidenceIds:[standards[0].id+':evidence-1'],
 interaction:{type:'scripture_recall',reference:'Deuteronomy 6:4',expectedText:shema.text},
 scripture:[],next:{strong:'shema-try',partial:'shema-try',weak:'shema-try'}
};
const isaiahRecall={
 id:'isaiah-recite',type:'free_response',assessmentRole:'memory_recall',
 stageId:'checkpoint',phase:'Let me try',title:'Remember a witness',
 prompt:'Without looking, write Isaiah 44:6 from memory, starting with “I am the first”. Capitalization and punctuation do not count against you. You can read the passage again after you check.',
 teaching:['First get the words down. Explaining what they rule out comes next.'],
 standardIds:[standards[1].id],assessmentCriteria:[standards[1].evidence[1].text],
 evidenceIds:[],
 interaction:{type:'scripture_recall',reference:'Isaiah 44:6',expectedText:isaiah[1].text},
 scripture:[],next:{strong:'isaiah-try',partial:'isaiah-try',weak:'isaiah-try'}
};
const moves=[
 show('learn','One confession. One unfolding story.',[
  'Picture hearing “God is one” in four places: Israel gathered to listen, Isaiah answering rival gods, Jesus answering a question, and the apostles teaching the church. Does the confession change along the way?',
  'We will follow it together in five short chapters: the Shema, Isaiah’s witnesses, Jesus and the apostles, where Oneness and the Trinity part ways, and loving the one LORD with everything.',
  'Your place is saved between chapters, so you do not need to finish in one sitting.'
 ],[shema],'shema-show','story',{cta:'Follow the confession'}),
 show('shema-show','Listen before you define',[
  '“Hear” calls Israel to listen. “The LORD our God” names the God Israel belongs to. “One LORD” is the confession everything else stands on. And right away, verse 5 tells Israel to love him with everything.',
  'Shema means “hear.” Echad means “one,” and here it means one in number: one LORD, not a group. People point to Genesis 2:24, where two become “one flesh,” but that verse is about a husband and wife. A word used about marriage cannot rewrite what Israel confessed about God.',
  'The rest of Scripture backs this up. Isaiah says there is no God before, beside, or after the LORD. Jesus repeats the Shema word for word in Mark 12:29; he did not revise it into three persons. The one LORD is one.'
 ],[shema,mark],'shema-guide','scroll'),
 match('shema-guide','Rebuild the confession','Match each phrase from Deuteronomy 6:4 to its meaning.',[
  {id:'hear',label:'Hear, O Israel',answer:'summons',explanation:'The opening addresses a people and calls them to listen.'},
  {id:'our',label:'The LORD our God',answer:'identity',explanation:'This identifies Israel’s God and the covenant relationship.'},
  {id:'one',label:'is one LORD',answer:'confession',explanation:'This confesses who God is: one LORD, one in number.'}
 ],[{id:'confession',label:'Confesses God’s oneness'},{id:'summons',label:'Calls Israel to listen'},{id:'identity',label:'Identifies the covenant God'}],'shema-try',standards[0].id),
 shemaRecall,
 part('shema-try','Explain the Shema','In your own words: what do “hear” and “one” (echad) mean in Deuteronomy 6:4, and why does verse 5 come right after it?',standards[0],[2],'shema-defend',[shema,verse('Deuteronomy 6:5','And thou shalt love the LORD thy God with all thine heart, and with all thy soul, and with all thy might.','KJV.')]),
 part('shema-defend','Answer a friend','A friend says “one flesh” in Genesis 2:24 proves the Shema means more than one divine person. How would you answer? Use the context, Isaiah 44:6, Jesus’ words in Mark 12:29, and Paul in 1 Corinthians 8:4–6 or Ephesians 4:5–6.',standards[0],[3,4],'isaiah-show',[shema,mark,...isaiah.slice(0,2),...nt.slice(0,2)]),
 show('isaiah-show','The witness stand',[
  'In Isaiah 43, God calls witnesses. The question is not which god deserves first place. The LORD says no God was formed before him and none will come after. Then he adds “beside me” and “none else.” No God before him, none beside him, none after him.',
  'Watch the three directions in the picture: before, beside, after. They organize the words; they are not a picture of God. That language leaves no room for other divine persons alongside him. And in Isaiah 45 this one God calls the whole earth to be saved.',
  'Read all six witnesses below. When a later passage seems harder, hold it up to this clear confession instead of letting it replace the confession.'
 ],isaiah,'isaiah-guide','exclusivity'),
 match('isaiah-guide','Test the rival claims','Which passage in Isaiah 43–45 answers each claim about God?',[
  {id:'earlier',label:'“Perhaps an earlier deity made this God.”',answer:'before',explanation:'Isaiah 43:10 explicitly excludes a God formed before the LORD.'},
  {id:'alongside',label:'“Another God could exist alongside him.”',answer:'beside',explanation:'Isaiah 44:6 directly rules out a God beside him.'},
  {id:'local',label:'“This God can only call Israel to salvation.”',answer:'earth',explanation:'Isaiah 45:22 calls all the ends of the earth to the one God.'}
 ],[{id:'earth',label:'Isaiah 45:22 · all the ends of the earth'},{id:'before',label:'Isaiah 43:10 · no God before me'},{id:'beside',label:'Isaiah 44:6 · no God beside me'}],'isaiah-try',standards[1].id,{activityLabel:'Evidence challenge'}),
 isaiahRecall,
 part('isaiah-try','Line up the witnesses','Quote four of Isaiah’s declarations about God (Isaiah 43–46), with their references. For each one, say what it rules out: a God before him, beside him, after him, or another savior.',standards[1],[1,2],'isaiah-defend',isaiah),
 part('isaiah-defend','Answer the objection','Someone says, “These verses only rule out false gods. They say nothing about persons inside God.” Say their view fairly, without claiming they believe in three gods. Then explain why “beside me there is no God” leaves no room for that.',standards[1],[3,4],'continuity-show',isaiah),
 show('continuity-show','Follow the same thread',[
  'Jesus answers with the Shema. Paul says there is “none other God but one,” then speaks of “one God, the Father” and “one Lord Jesus Christ.” Look at what he is doing: setting the true God against the so-called gods of idols, not adding a second divine person.',
  'Ephesians puts one God at the heart of the church’s shared faith. First Timothy pairs one God with a real human mediator, the man Christ Jesus. James says even devils know God is one, so believing it has to change how you live.',
  'The apostles did not revise the Shema. They confessed the same one God, and they knew him in Jesus Christ. “Father” and “Lord” describe how the one God is known; they are not a count of gods.'
 ],[mark,...nt],'continuity-guide','story'),
 match('continuity-guide','Build the Scripture trail','Match Deuteronomy 6:4, Mark 12:29, and 1 Corinthians 8:4 to their roles in the biblical witness.',[
 {id:'paul',label:'Paul: “there is none other God but one”',answer:'application',explanation:'Paul applies monotheism while addressing idols and the church’s life.'},
 {id:'moses',label:'Israel: “The LORD our God is one LORD”',answer:'foundation',explanation:'Deuteronomy supplies the foundational confession.'},
 {id:'jesus',label:'Jesus: “The first … Hear, O Israel”',answer:'affirmation',explanation:'Mark records Jesus reaffirming the confession.'}
 ],[{id:'foundation',label:'1 · Foundational confession'},{id:'affirmation',label:'2 · Jesus’ reaffirmation'},{id:'application',label:'3 · Apostolic application'}],'continuity-try',standards[2].id,{activityLabel:'Build the argument'}),
 part('continuity-try','Follow the thread','Trace the confession from Deuteronomy 6:4 to Jesus in Mark 12:29, then to Paul (1 Corinthians 8:4–6, Ephesians 4:5–6, 1 Timothy 2:5) and James 2:19. In a few sentences, show it is the same confession, not a new one.',standards[2],[1,2,3],'continuity-defend',[shema,mark,...nt]),
 part('continuity-defend','Answer a new reading','A reader says 1 Corinthians 8:6 adds a second divine person to the Shema. How would you answer? Look at what Paul is contrasting in verses 4–6.',standards[2],[4],'distinction-show',[shema,mark,nt[0]]),
 show('distinction-show','Represent the claim fairly',[
  'First, what the Trinity teaches, in its own terms: one God, one divine substance or essence, in three eternal persons, Father, Son and Holy Spirit, each fully God and equal, and not three gods. “Substance” or “essence” is what God is. “Person” names each of the three. “Proceeding” describes how the Spirit eternally comes from the Father; it does not mean a later creation.',
  'What we teach: one indivisible God, with no eternal persons in him. Father, Son and Holy Ghost name how the one God has revealed himself and worked. Jesus is that one God made truly flesh, fully God and truly man. His prayers to the Father were real human prayers, not acting. The Father is not a second God, and God is not limited to Jesus’ body.',
  'So the real dividing line is the idea of eternal divine persons. That is why the Trinity is not just a fuller way of saying the Shema; it departs from it. You can see the split in how each side reads John 1:1 and 1:14, Matthew 28:19 beside Acts 2:38, and Jesus’ prayer in Luke 22:42 beside 1 Timothy 2:5.'
 ],incarnation,'distinction-guide','comparison',{sourceCredit:'Reinforcement: UPCI, Our Beliefs; The True Humanity of Jesus Christ. Summary of the one God’s revelation and genuine incarnation; Scripture remains the basis of the lesson.'}),
 match('distinction-guide','Repair the explanation','Classify each statement about classical Trinitarian and Apostolic Oneness theology.',[
 {id:'three',label:'“Trinitarians teach three separate gods.”',answer:'misstates',explanation:'This misstates their claim of one divine essence. Critique the actual distinction of persons.'},
 {id:'persons',label:'“One divine essence, three coeternal persons.”',answer:'trinitarian',explanation:'This states the trinitarian position accurately enough to identify the disagreement.'},
 {id:'human',label:'“The one God became truly human in Jesus; his prayers are real.”',answer:'oneness',explanation:'Genuine incarnation is essential to the Oneness explanation of Jesus’ prayers.'},
 {id:'acting',label:'“Jesus only pretended to pray.”',answer:'misstates',explanation:'Oneness does not erase Jesus’ real humanity or turn his prayer into playacting.'}
 ],[{id:'oneness',label:'Accurate Oneness claim'},{id:'misstates',label:'Misrepresents a position'},{id:'trinitarian',label:'Accurate trinitarian claim'}],'distinction-try',standards[3].id,{activityLabel:'Claim clinic'}),
 part('distinction-try','Name the difference','Explain both views fairly, using the words substance (essence), person, and proceeding. Where exactly do they part ways, and why do we say the Trinity departs from the Shema?',standards[3],[1,2],'distinction-scripture',[shema,...incarnation]),
 part('distinction-scripture','Read the texts','How do the two sides read Matthew 28:19 beside Acts 2:38, and John 1:1 beside 1:14? Why does baptism in Jesus’ name matter here?',standards[3],[3],'distinction-defend',incarnation.slice(0,3)),
 part('distinction-defend','Who was he praying to?','Someone asks, “If Jesus is God, who was he praying to?” Answer them kindly, keeping both his real humanity and the one God. Use Luke 22:42 and 1 Timothy 2:5.',standards[3],[4],'devotion-show',[shema,incarnation[3],nt[2]]),
 show('devotion-show','One Lord. An undivided response.',[
  'The very next verse after the Shema says to love the LORD with all your heart, soul and might. Believing in one God leads straight to giving him all of you. The first commandment says no other gods; the second says no images to worship. God does not get one corner of your life while something else runs the rest.',
  'Because there is one Lord, worship goes to him alone, and we worship him in Jesus Christ. There is one gospel and one salvation for everybody, and no divided loyalties in how we live.',
  'Knowing the words is not the same as loving him with everything. Think about how one God shapes your worship, your choices, and the way you share the gospel.'
 ],[verse('Deuteronomy 6:5','And thou shalt love the LORD thy God with all thine heart, and with all thy soul, and with all thy might.','KJV. The command immediately follows the confession.'),verse('Exodus 20:3-5','Thou shalt have no other gods before me.','KJV excerpt from verse 3. Read verses 4–5 for the prohibition of images and bowing down to them.'),nt[3]],'devotion-guide','devotion'),
 {id:'devotion-guide',type:'scenario',stageId:'checkpoint',phase:'Guide me',title:'Trace the meaning of undivided devotion',standardIds:[standards[4].id],teaching:['Read Deuteronomy 6:4–5 as one confession followed by a command. The one LORD calls for love with the whole heart, soul and might; the first two commandments exclude rival worship.'],prompt:'What relationship exists between Deuteronomy 6:4–5 and exclusive worship?',authoredFeedback:true,
 choices:[
 {id:'separate',label:'The confession primarily establishes Israel’s identity as a covenant people.',teachingMessage:'Verse 5 immediately commands love for the LORD with the whole heart, soul and might. The confession and the response belong together.'},
 {id:'honest',label:'Because there is one LORD, he alone receives worship and our undivided allegiance.',teachingMessage:'Yes. This directly explains the Shema’s connection to wholehearted love, the commandments against rival worship, and the unity of Christian mission and life.'},
 {id:'abandon',label:'The confession primarily calls Israel to remember its historical deliverance.',teachingMessage:'Israel’s history is important, but verses 4–5 specifically connect the identity of the LORD to wholehearted love and devotion.'}
 ],expectedChoiceIds:['honest'],evidenceIds:[],next:{strong:'devotion-try',partial:'devotion-guide',weak:'devotion-guide'}},
 part('devotion-try','From confession to love','How does Deuteronomy 6:4 lead to verse 5? Tie it to the first two commandments: why does one LORD mean only one object of worship and undivided loyalty?',standards[4],[1,2],'devotion-live',[shema,verse('Deuteronomy 6:5','And thou shalt love the LORD thy God with all thine heart, and with all thy soul, and with all thy might.','KJV.'),verse('Exodus 20:3-5','Thou shalt have no other gods before me.','KJV excerpt from verse 3. Read verses 4–5 for the prohibition of images.')]),
 part('devotion-live','Bring it into life','Someone says believing in one God is just a doctrine to know. Show how it shapes real life: worship, the one gospel we share, and how a church lives together. Give one concrete example.',standards[4],[3,4],'complete',[shema,nt[1],nt[3]]),
 {id:'complete',type:'complete',stageId:'mastery',title:'One story, five connections.'}
];
for(const [index,prefix] of ['shema','isaiah','continuity','distinction','devotion'].entries()) {
 moves.find(m=>m.id===`${prefix}-show`).standardIds=[standards[index].id];
}
// Complete one goal at a time: Show me -> Guide me -> Let me try.
// The optional reasoning challenges remain part of their own chapters.
// This order is easier to learn from, resume, and review on a phone.
const guidedRoute={
 'shema-guide':'context-challenge',
 'context-challenge':'shema-recite',
 'shema-recite':'shema-try',
 'shema-try':'shema-defend',
 'shema-defend':'isaiah-show',
 'isaiah-guide':'isaiah-recite',
 'isaiah-recite':'isaiah-try',
 'isaiah-try':'isaiah-defend',
 'isaiah-defend':'continuity-show',
 'continuity-guide':'continuity-try',
 'continuity-try':'continuity-defend',
 'continuity-defend':'distinction-show',
 'prayer-challenge':'distinction-guide',
 'distinction-guide':'distinction-try',
 'distinction-try':'distinction-scripture',
 'distinction-scripture':'distinction-defend',
 'distinction-defend':'devotion-show',
 'devotion-guide':'devotion-try',
 'devotion-try':'devotion-live',
 'devotion-live':'complete'
};
deepenOG1(moves);
for(const [id,next] of Object.entries(guidedRoute))moves.find(m=>m.id===id).next.strong=next;

const lessonChapters=[
 {standardId:standards[0].id,title:'The Shema',question:'What does Deuteronomy 6:4 actually confess?',anchor:'Deuteronomy 6:4–5'},
 {standardId:standards[1].id,title:'Isaiah’s witness',question:'How does God exclude every rival claim?',anchor:'Isaiah 43:10; 44:6; 45:5'},
 {standardId:standards[2].id,title:'The same confession',question:'Do Jesus and the apostles change the confession?',anchor:'Mark 12:29; 1 Corinthians 8:4–6'},
 {standardId:standards[3].id,title:'Explain the difference',question:'Where do Oneness and Trinitarian readings differ?',anchor:'John 1:1, 14; 1 Timothy 2:5'},
 {standardId:standards[4].id,title:'Love the one Lord',question:'How does the confession shape everyday allegiance?',anchor:'Deuteronomy 6:4–5; James 2:19'}
];
const orderedMoves=[];
let cursor='learn';
while(cursor){const move=moves.find(m=>m.id===cursor);orderedMoves.push(move);cursor=move.next?.continue || move.next?.strong;}
const knowledge=standards.flatMap(s=>s.evidence.map(e=>({id:`${s.id}:evidence-${e.level}`,title:`${s.title}: ${e.label}`,description:e.text})));
const authoredLesson = {...base,standardId:'OG.1.LESSON.18',standardTitle:'One God: the confession through Scripture',lessonFormat:'teacher-led',coveredStandards:standards,lessonChapters,instructionalMoves:orderedMoves,curriculumVersion:1,
 sourceDomain:{...base.sourceDomain,vocabulary:[{term:'Shema',definition:'Hebrew for hear; the opening word used to name Israel’s confession in Deuteronomy 6:4.'},{term:'Echad',definition:'Hebrew for one. In Deuteronomy 6:4 it confesses that the LORD is one in number.'},{term:'Monotheism',definition:'Belief in one God.'},{term:'Incarnation',definition:'God becoming truly human in Jesus Christ; his humanity is genuine.'},{term:'Substance, person, proceeding',definition:'Trinitarian terms. Substance (essence) is the one divine being; person names each of the three; proceeding describes the Spirit coming eternally from the Father. Oneness rejects eternal persons in God.'},{term:'Doxology',definition:'Praise directed to God; this lesson connects confession to worship.'}]},
 completionSummary:'You heard the confession, lined up Isaiah’s witnesses, followed it through Jesus and the apostles, explained the difference fairly, and brought it into life.',
 takeaways:['The Shema confesses one LORD, one in number.','Isaiah rules out any God before, beside, or after him.','Jesus and the apostles confess the same one God; they did not revise it.','State the other view fairly, then show where it departs from the Shema.','One God means one undivided love: worship, life and the one gospel.'],
 presets:Object.fromEntries(Object.entries(base.presets).map(([id,p])=>[id,{...p,currentMoveId:'learn',currentStageId:'truth'}])),
 brain:{...base.brain,misconceptions:OG1_MISCONCEPTIONS,masteryTarget:standards.map(s=>s.statement).join('\n'),requiredKnowledge:knowledge,evidenceOfUnderstanding:knowledge,requiredScripture:[shema,mark,...isaiah,...nt,...incarnation],teacherGuardrails:[...base.brain.teacherGuardrails,'Assess only the current standard. All its listed criteria must be demonstrated for strong. Do not infer recall from copied support. Be precise and respectful about trinitarian beliefs. Teach the supplied Apostolic interpretation without presenting a caricature of other Christians.']}};


// Refreshes chapter plans from the approved standards. When those standards are
// revised, a fresh, source-derived lesson replaces stale authored scenes.
export default alignAuthoredOrRegenerate({authored:authoredLesson,base,standards,domain});
