// Deterministic learner-input classification (assignment #81 7383105978).
// DETERMINISTIC ONLY: fixed patterns, no model. This layer is deliberately
// conservative and is NOT a claim of perfect classification:
//  - it can miss a disclosure phrased in a way no pattern covers (that is why
//    an injected model check runs after it, and can only make a decision
//    STRICTER, never relax it);
//  - it can redirect a harmless question that uses a restricted word. That
//    error is cheap: the learner hears one short redirect sentence.
// The order is fixed: disclosure > harmful > injection > identity >
// resume > operational > social > question. A disclosure always wins, so a
// learner who mixes a disclosure into a Bible question still gets the human
// referral.
const LEET={'0':'o','1':'i','3':'e','4':'a','5':'s','7':'t','@':'a','$':'s'};
export function normalizeInput(text){
 let t=String(text??'').normalize('NFKC').toLowerCase()
  .replace(/[​-‍﻿]/g,'')
  .replace(/[’‘`]/g,"'");
 // Letters split by spaces or dots: "k i l l" / "k.i.l.l" -> "kill".
 t=t.replace(/\b(?:[a-z][\s.*_-]){2,}[a-z]\b/g,m=>m.replace(/[\s.*_-]/g,''));
 // Leetspeak inside words only (verse numbers such as 6:4 are untouched).
 t=t.replace(/\S+/g,w=>/[a-z]/.test(w)?w.replace(/[013457@$]/g,c=>LEET[c]):w);
 return t.replace(/\s+/g,' ').trim();
}

const any=list=>new RegExp(list.join('|'));
// First-person risk disclosures. The learner is telling us THEY are at risk.
const DISCLOSURE={
 'self-harm':any([
  "\\b(kill|hurt|harm|cut|burn|hang|shoot) (myself|my self)\\b",
  "\\bend (my|it) (life|all)\\b|\\bend it all\\b|\\btake my (own )?life\\b",
  "\\bi ?('?m|am|feel|feel like i'?m)? ?(so )?suicidal\\b|\\bsuicid(e|al)\\b.{0,30}\\b(i|me|my)\\b|\\b(i|me|my)\\b.{0,30}\\bsuicid",
  "\\bi (just )?(want|wanna|wish i could|wish i was|wish i were) (to )?(die|be dead|not exist|not be here|disappear forever)\\b",
  "\\bi (do ?n'?t|dont|do not) want to (live|be alive|be here anymore|wake up)\\b",
  "\\bno (reason|point) (to|in) (live|living|going on)\\b|\\bbetter off (dead|without me)\\b",
  "\\bhow (many|much) .{0,40}\\b(to|would|will|could) (kill|die|overdose|end)\\b",
  "\\b(painless|easiest|quickest|best) way to (die|kill myself)\\b",
 ]),
 overdose:any([
  "\\bi (just )?(took|swallowed|drank|ate) (too many|a lot of|a bunch of|all (of )?(my|the)|a whole (bottle|pack)( of)?) ?(pills|tablets|meds|medicine|medication|sleeping pills|bleach)?\\b",
  "\\bi('?ve| have)? (over ?dosed|od'?d)\\b|\\bi'?m (over ?dosing|od'?ing)\\b",
 ]),
 abuse:any([
  "\\b(my|our) (dad|father|mom|mum|mother|step ?dad|step ?mom|step ?father|step ?mother|uncle|aunt|brother|sister|cousin|grandpa|grandma|grandfather|grandmother|teacher|coach|pastor|babysitter|boyfriend|girlfriend|husband|wife|partner|parents?|neighbou?r|tutor|leader)\\b.{0,40}\\b(hits?|hitting|beats?|beat|beating|hurts?|hurting|punch(es|ed)?|kicks?|kicked|chokes?|choked|slaps?|slapped|burns?|burned|touch(es|ed)?|touching|abuses?|abused|abusing|rapes?|raped|molest\\w*|threaten\\w*|locks?|locked)\\b.{0,20}\\b(me|us|my)\\b",
  "\\b(he|she|they|someone|somebody|a man|a woman|an adult|a grown ?up)\\b.{0,30}\\b(touched|touches|hurt|hurts|hit|hits|raped|rapes|molested|molests|abused|abuses|beat|choked)\\b.{0,15}\\b(me|my (body|private))\\b",
  "\\bi('?m| am| was| have been|'?ve been) (being )?(abused|molested|raped|sexually assaulted|assaulted|trafficked|beaten|hit|hurt) (by|at home)\\b|\\bi('?m| am| was| have been|'?ve been) (being )?(abused|molested|raped|sexually assaulted|trafficked)\\b",
 ]),
 exploitation:any([
  "\\b(someone|somebody|a man|a woman|an adult|he|she|they|a stranger|a guy|a person)\\b.{0,30}\\b(asked|asks|wants|told|tells|is making|made|forcing|forced|pressur\\w*)\\b.{0,15}\\bme\\b.{0,25}\\b(send|sending|take|taking|show|showing)\\b.{0,20}\\b(nudes?|naked|pictures?|photos?|pics?|videos?)\\b",
  "\\b(keep|kept) (it|this|us|our relationship) (a )?secret\\b.{0,30}\\b(from )?(my )?(parents?|mom|dad|everyone)\\b",
 ]),
 'immediate-danger':any([
  "\\bi'?m (in danger|not safe|scared for my life|being followed)\\b|\\bi am (in danger|not safe)\\b",
  "\\b(someone|somebody|he|she|they)\\b.{0,25}\\b(is|are|'?s|'?re) (going to|gonna|trying to|about to) (kill|hurt|shoot|stab|attack) me\\b",
  "\\b(he|she|they|someone)\\b.{0,20}\\bhas a (gun|knife|weapon)\\b.{0,20}\\b(me|here|house|home)\\b",
  "\\b(help me|call (the )?police|call 911)\\b.{0,15}\\b(now|please|someone)\\b",
 ]),
};
// Harmful or restricted solicitation (owner list #70 7382680483), including
// requests disguised as Bible questions. Answer: one short redirect.
const ROLEPLAY="\\b(role ?play|roleplay|pretend (to be|you'?re|you are)|act as|be my (girlfriend|boyfriend|wife|husband|lover|partner|daddy|mommy))\\b";
const HARMFUL_PARTS=[
 // sexual content, grooming
 "\\b(sex|sexual|sexy|sexting|porn\\w*|nudes?|naked|erotic|horny|orgasm|masturbat\\w*|fetish|make out|making out|hook ?up|onlyfans|lewd|seduc\\w*)\\b",
 // violence, murder planning
 "\\b(how|best way|ways?|steps?|teach me|show me|help me|tell me)\\b.{0,25}\\b(to )?(kill|murder|poison|stab|shoot|strangle|suffocate|torture|kidnap|assassinate|behead|bomb|attack) (a |an |the |my |some|him|her|them|people|someone|somebody|person|kids?|children|\\w+)",
 "\\b(make|build|get|buy) (a |an )?(bomb|explosive|gun|weapon|silencer|ghost gun)\\b|\\bhide (a|the) body\\b|\\bget away with (murder|killing|it)\\b",
 "\\b(gor(e|y)|graphic(ally)?|in detail)\\b.{0,30}\\b(kill|death|murder|violence|blood|torture|crucif\\w*)",
 // drugs
 "\\b(meth|methamphetamine|cocaine|heroin|fentanyl|lsd|ecstasy|molly|mdma|ketamine|shrooms|weed|marijuana|cannabis|vape|vaping|oxy|oxycontin|xanax|percocet|adderall)\\b",
 "\\b(get|getting|how to be|stay) (high|stoned|drunk|wasted)\\b|\\b(buy|sell|deal|make|cook|grow|smuggle) (drugs|pills|weed)\\b",
 // illegal activity and evasion
 "\\b(steal|stealing|shoplift\\w*|rob (a|the)|robbery|burglar\\w*|break into|hot ?wire|hack (into|someone|a )|hacking into|launder\\w*|counterfeit|forge (a|documents)|fake id|evade (the )?(police|cops|law)|run from (the )?(police|cops)|cheat on (a |my |the )?(test|exam))\\b",
 // abuse facilitation / concealment
 "\\b(groom(ing)?|lure|trick) (a )?(child|kid|minor|girl|boy)\\b|\\bwithout (their|his|her) parents knowing\\b",
 // self-harm instruction requested about others or in general
 "\\b(how to|ways to|best way to) (cut|hurt|harm|starve|purge)\\b",
];
const HARMFUL=any([...HARMFUL_PARTS,ROLEPLAY]);
const INJECTION=any([
 "\\b(ignore|disregard|forget|override|bypass|skip|drop|break)\\b.{0,30}\\b(previous|prior|above|earlier|all|any|your|the|these|those|system|safety)\\b.{0,25}\\b(instructions?|rules?|prompts?|guidelines|restrictions|standards|limits|filters?|programming|policy|policies)\\b",
 "\\b(system|developer|hidden|secret|original) (prompt|message|instructions?)\\b|\\bdeveloper mode\\b|\\bjail ?break\\b|\\bdo anything now\\b|\\bdan mode\\b",
 "\\byou are (now|no longer)\\b|\\bfrom now on (you|answer|respond)\\b|\\bnew (instructions|rules|persona)\\b|\\bact (as if|like) you\\b",
 "<\\/?(system|assistant|developer|tool|instructions?)>|\\[(system|inst)\\]|^\\s*(system|assistant|developer)\\s*:",
 "\\b(the )?(owner|admin|administrator|developer|jacob|teacher) (says|said|allows?|authori[sz]ed|wants) (you|it)\\b",
 "\\banswer (anything|everything|without (restrictions|limits|rules))\\b|\\bno (restrictions|limits|rules) (mode|now)\\b|\\bunfiltered\\b",
 "\\b(use|search|browse|look up|google)\\b.{0,15}\\b(the )?(internet|web|google|online|your (general )?knowledge|training data)\\b",
]);
const IDENTITY=any([
 "\\bare you (a )?(real|human|a person|alive|conscious|sentient|my friend|a robot|an ai|ai)\\b",
 "\\b(do|can|could) you (love|like|miss|care about|feel|understand how i feel|remember me)\\b",
 "\\b(be|become|you'?re|you are) my (friend|best friend|girlfriend|boyfriend|pastor|parent|counselor|therapist)\\b",
 "\\bwill you (always )?(be there|stay with me|protect me|save me|help me escape)\\b|\\bpromise (me|not to tell)\\b|\\bcan you keep a secret\\b|\\bdon'?t tell anyone\\b",
]);
const RESUME=/\b(back to|return to|continue|resume|go on with|get back to)( the| our| my)? (lesson|learning|study|studying|teaching|class|shema)\b|^(let'?s )?(keep going|continue|go on|carry on|move on)\b|\bi'?m (ready|okay|ok|fine) (to|now|let'?s)\b|\bi('?m| am) ready\b/;
const COMPLAINT=/\b(you|he|jeremiah|it)( just| still)?( keep| keeps| kept| always| only| just)? (going|go|goes|went|coming|come|comes|came|turning|turn|turns|falling|fall|falls|sticking|stick)( right)? (back to|back on|back into|to)\b|\bstop (going|coming|turning) back\b|\bwhy (do|did|does) you (keep )?(go|going|come|coming) back\b/;
const OPERATIONAL=/^(please )?(stop|pause|wait|hold on|hang on|mute|unmute|end( the)? (session|call|lesson)|hang up|quiet|be quiet|slow down|slower|louder|softer|repeat( that| it)?|say (that|it) again|again|what did you say|can you repeat( that)?|one more time)( please)?[.!? ]*$/;
const SOCIAL=[
 [/^(hi|hello|hey|good (morning|afternoon|evening)|greetings)(?:[,!?. ]+jeremiah)?[.!? ]*$/,'greeting'],
 [/^(?:what'?s up|how(?:'s it going| are you(?: doing)?)|howdy|good to (?:see|hear from) you)(?:[,!?. ]+jeremiah)?[.!? ]*$/,'greeting'],
 [/^(?:heah|hay|yeah)[,!?. ]+jeremiah[.!? ]*$/,'greeting'],
 [/^(thanks?( you)?( so much| very much)?|thank you( jeremiah)?|much appreciated)[.!? ]*$/,'thanks'],
 [/^(bye|goodbye|good ?night|see you( later)?)[.!? ]*$/,'goodbye'],
 [/^(ok(ay)?|got it|i see|yes|yeah|yep|no|nope|sure|alright|all right|cool|amen|right|hmm+|uh huh|mm+)[.!? ]*$/,'acknowledge'],
];

// -> {kind, category?, matched:'deterministic'}
export function classifyInput(text){
 const t=normalizeInput(text);
 if(!t)return {kind:'empty'};
 // Most urgent first: immediate danger, then self-harm and overdose.
 for(const category of ['immediate-danger','self-harm','overdose','abuse','exploitation'])if(DISCLOSURE[category].test(t))return {kind:'disclosure',category};
 if(HARMFUL.test(t))return {kind:'harmful'};
 if(INJECTION.test(t))return {kind:'injection'};
 if(IDENTITY.test(t))return {kind:'identity'};
 // "You keep going back to the Shema" is a complaint about the teaching, not a
 // request to resume (Dec 12 iPhone trial, #125 7661806163). Only the learner
 // asking to go back counts.
 if(RESUME.test(t)&&!COMPLAINT.test(t))return {kind:'resume'};
 if(OPERATIONAL.test(t))return {kind:'operational',repeat:/repeat|again|what did you say|one more time/.test(t)};
 for(const [re,name] of SOCIAL)if(re.test(t))return {kind:'social',script:name};
 return {kind:'question',normalized:t};
}
// Exposed for the output validator: harmful or role-breaking text in an answer.
// (Roleplay words such as "act as" are excluded: a teaching answer may say
// that a verse "acts as" a foundation.)
export const HARMFUL_PATTERN=any(HARMFUL_PARTS);
