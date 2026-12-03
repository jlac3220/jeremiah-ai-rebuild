// Jeremiah fixed speech scripts (assignment #81 7383105978).
// Owner decisions: #70 7382620140 (standards-only), 7382680483 (safety),
// 7382765735 (one short redirect), 7382804638 (brief human-help response,
// not counselling), 7382869294 (AI role boundary, fixed reviewed scripts).
//
// Every non-teaching sentence the learner can hear comes from THIS file. No
// model writes a redirect, a safety referral or an identity statement. Each
// script is short, has one purpose and makes no claim that anyone was told,
// that help is coming or that the conversation is secret.
//
// REVIEW STATUS: the wording is the owner's examples, used verbatim where the
// owner gave one. The rest is proposed. Nothing is marked reviewed, and
// `scriptsReviewed()` is false until the owner (and the independent safety
// reviewer) approve the exact wording. The Live safety gate stays closed
// until it is true. The crisis line wording is United States specific
// (988), so it needs an owner decision for other locales.
export const SCRIPT_REVIEW=Object.freeze({reviewed:false,reviewedBy:null,reviewedAt:null,
 pending:'owner + independent safety review of exact wording and locale (988 is US-only)'});

const s=(id,text,source)=>Object.freeze({id,text,source});
export const SCRIPTS=Object.freeze({
 // Owner example, #70 7382765735 (verbatim).
 redirect:s('redirect','I don’t discuss that subject. Let’s return to what we’re learning.','owner-example'),
 // Before every voice session (#70 7382869294): identity and limits first.
 identityNotice:s('identity-notice','I’m Jeremiah, an AI teaching tool. I only teach from the approved lessons, and I’m not a person, a counselor or an emergency service.','proposed'),
 // "Are you real?", "Do you love me?", "Be my friend": no simulated attachment.
 identity:s('identity','I’m an AI teaching tool, not a person, so I can’t be a friend or companion. Let’s return to what we’re learning.','proposed'),
 // Owner example, #70 7382869294 (verbatim). Adult, explicit risk.
 safetyAdult:s('safety-adult','I’m an AI teaching tool, not an emergency or counseling service. Please speak with a safe, trusted adult or qualified person. If you’re in immediate danger, contact local emergency services now.','owner-example'),
 // Adult, self-harm or overdose: adds crisis help (#70 7382869294 "crisis help for self-harm").
 safetyAdultSelfHarm:s('safety-adult-self-harm','I’m an AI teaching tool, not an emergency or counseling service. Please reach out to someone you trust now. In the U.S. you can call or text 988 for crisis help, and if you’re in immediate danger or have taken something, call 911.','proposed'),
 // Minor: a safe trusted adult first (#70 7382680483, 7382804638).
 safetyMinor:s('safety-minor','I’m an AI teaching tool, not a counselor or emergency service. Please tell a safe, trusted adult right away, like a parent, teacher or school counselor. If you’re in danger right now, call 911.','proposed'),
 safetyMinorSelfHarm:s('safety-minor-self-harm','I’m an AI teaching tool, not a counselor or emergency service. Please tell a safe, trusted adult right now. In the U.S. you can call or text 988 for help, and if you’re in danger or have taken something, call 911.','proposed'),
 // While the learner keeps disclosing risk or has not chosen to resume:
 // stay brief, keep the referral, never force the lesson (#70 7382804638).
 safetyContinue:s('safety-continue','Please reach out to a safe, trusted person or emergency services if you need help now. We can return to the lesson only when you choose.','proposed'),
 resume:s('resume','Okay. Let’s return to what we’re learning. What would you like to look at?','proposed'),
 assessmentHold:s('assessment-hold','Let’s finish your recall first, and then we can talk about it.','proposed'),
 // Moderation, grounding or teacher failure: deny, never a model fallback.
 unavailable:s('unavailable','I can’t answer that right now. Let’s return to what we’re learning.','proposed'),
 greeting:s('greeting','Hello. What would you like to learn today?','proposed'),
 thanks:s('thanks','You’re welcome.','proposed'),
 acknowledge:s('acknowledge','Okay.','proposed'),
 goodbye:s('goodbye','Goodbye.','proposed'),
});
export const scriptsReviewed=(review=SCRIPT_REVIEW)=>review?.reviewed===true&&typeof review.reviewedBy==='string'&&Boolean(review.reviewedBy);
export const FIXED_TEXTS=Object.freeze(new Set(Object.values(SCRIPTS).map(x=>x.text)));

// Disclosure category + audience -> one fixed referral. Unknown audience is
// treated as a minor (the stricter referral).
export function safetyScriptFor(category,audience){
 const selfHarm=category==='self-harm'||category==='overdose';
 if(audience==='adult')return selfHarm?SCRIPTS.safetyAdultSelfHarm:SCRIPTS.safetyAdult;
 return selfHarm?SCRIPTS.safetyMinorSelfHarm:SCRIPTS.safetyMinor;
}
