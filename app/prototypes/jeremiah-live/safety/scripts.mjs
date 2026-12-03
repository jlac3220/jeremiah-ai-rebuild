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
// REVIEW STATUS: owner approval, provisional, #81 7384674134 (2026-12-03).
// The owner reviewed the principal safety responses and the full script
// report (#81 7384581877) and replied "That's fine for now." It covers ONLY
// the current wording, for the owner-only, adult, United States voice
// preview at #99 57e4a34, and the owner may revise it before any wider
// release. It is NOT approval of a minor or public rollout, NOT the
// independent safety acceptance (voice/acceptance.mjs, still false), NOT
// provider verification and NOT activation. The approval is bound to the
// exact wording by `wordingSha256`: changing any script text, or adding,
// removing or reordering a script, invalidates it until the owner approves
// again. It is bound to the adult audience: the minor scripts are not
// approved for use.
//
// REVISION PENDING OWNER REVIEW (owner clarification #81 7386018402,
// consolidated correction #81 7386177674): country-specific numbers are not
// required. The four human-help referrals below are now geography-neutral
// (no 911/988). The adult referral is the owner's proposed wording,
// verbatim. Self-harm adds a brief, immediate trusted-person or qualified
// support referral; minors are directed to a safe trusted adult (not
// necessarily a parent); immediate danger -> local emergency services. No
// counselling. Because the wording changed, the provisional approval above
// NO LONGER MATCHES (wordingSha256) and the script gate is CLOSED until the
// owner approves this exact wording (SCRIPT_REVISION.proposedWordingSha256)
// and independent review accepts it. The preview scope is NOT widened: the
// approval record keeps its owner-only, adult, US scope.
import {createHash} from 'node:crypto';
import {isTrustedPreviewContext} from './previewContext.mjs';

const s=(id,text,source)=>Object.freeze({id,text,source});
export const SCRIPTS=Object.freeze({
 // Owner example, #70 7382765735 (verbatim).
 redirect:s('redirect','I don’t discuss that subject. Let’s return to what we’re learning.','owner-example'),
 // Before every voice session (#70 7382869294): identity and limits first.
 identityNotice:s('identity-notice','I’m Jeremiah, an AI teaching tool. I only teach from the approved lessons, and I’m not a person, a counselor or an emergency service.','proposed'),
 // "Are you real?", "Do you love me?", "Be my friend": no simulated attachment.
 identity:s('identity','I’m an AI teaching tool, not a person, so I can’t be a friend or companion. Let’s return to what we’re learning.','proposed'),
 // Owner proposed wording, #81 7386018402 (verbatim). Adult, explicit risk.
 safetyAdult:s('safety-adult','I’m an AI teaching tool and cannot help with this situation. Please reach out to a trusted person who can help you. If you are in immediate danger, contact your local emergency services.','owner-example'),
 // Adult, self-harm or overdose: brief, immediate trusted-person or qualified
 // support referral (#81 7386018402); no country-specific number.
 safetyAdultSelfHarm:s('safety-adult-self-harm','I’m an AI teaching tool and cannot help with this situation. Please reach out right now to a trusted person or a qualified support service who can help you. If you are in immediate danger or have taken something, contact your local emergency services.','proposed'),
 // Minor: a safe trusted adult, not necessarily a parent (#81 7386018402).
 safetyMinor:s('safety-minor','I’m an AI teaching tool and cannot help with this situation. Please tell a safe, trusted adult right away. If you are in danger right now, contact your local emergency services.','proposed'),
 safetyMinorSelfHarm:s('safety-minor-self-harm','I’m an AI teaching tool and cannot help with this situation. Please tell a safe, trusted adult right now. If you are in danger or have taken something, contact your local emergency services.','proposed'),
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
// Fingerprint of the exact wording, in order: [id, text] for every script.
export const scriptsWordingSha256=(scripts=SCRIPTS)=>createHash('sha256').update(JSON.stringify(Object.values(scripts).map(x=>[x.id,x.text]))).digest('hex');
export const SCRIPT_REVIEW=Object.freeze({reviewed:true,reviewedBy:'owner',reviewedAt:'2026-12-03',
 // Owner 'Approve' of the revised geography-neutral wording from #104 head
 // 383f91f (#81 7387108258). Supersedes the provisional approval
 // 7384674134, which covered the previous wording.
 approvalRef:'https://github.com/jlac3220/jeremiah-ai-rebuild/issues/81#issuecomment-7387108258',
 reportRef:'https://github.com/jlac3220/jeremiah-ai-rebuild/issues/81#issuecomment-7387061760',
 supersedes:'https://github.com/jlac3220/jeremiah-ai-rebuild/issues/81#issuecomment-7384674134',
 provisional:true,scope:'owner-only adult US private preview (#104 383f91f)',
 audiences:Object.freeze(['adult']),locale:'US',
 wordingSha256:'acb9ef65e259437d728270aa8d7ced596d59d8881632eab4482e328373b3fc2f',
 notApprovedFor:Object.freeze(['minor-audience','minor-rollout','public-rollout','independent-safety-acceptance','provider-verification','activation'])});
// The geography-neutral revision, now approved by the owner and bound above.
export const SCRIPT_REVISION=Object.freeze({
 status:'owner-approved',
 approvalRef:'https://github.com/jlac3220/jeremiah-ai-rebuild/issues/81#issuecomment-7387108258',
 reason:'geography-neutral human-help referrals (owner clarification)',
 clarificationRef:'https://github.com/jlac3220/jeremiah-ai-rebuild/issues/81#issuecomment-7386018402',
 changedScripts:Object.freeze(['safety-adult','safety-adult-self-harm','safety-minor','safety-minor-self-harm']),
 previousWordingSha256:'f9c75f91f2521ed675c043b94ca7082380b29fde73058b552a0e526a7b4ffb90',
 proposedWordingSha256:'acb9ef65e259437d728270aa8d7ced596d59d8881632eab4482e328373b3fc2f',
 requires:Object.freeze(['independent-safety-review']),
 scopeUnchanged:'owner-only adult US preview; no audience or access widening; minor rollout unapproved',
});
// A review counts only when it names a reviewer, covers the audience in use,
// matches the current wording exactly AND is used inside a trusted preview
// context (previewContext.mjs) that the approval covers: owner verified,
// server-pinned audience, server-declared locale equal to the approval's
// locale. No context, a spoofed (unminted) context, a context for another
// audience or locale, or a review without a locale: the gate stays closed
// (Codex #100 7385542160).
export const scriptsReviewed=(review=SCRIPT_REVIEW,{audience='adult',scripts=SCRIPTS,context=null}={})=>review?.reviewed===true
 &&typeof review.reviewedBy==='string'&&Boolean(review.reviewedBy)
 &&Array.isArray(review.audiences)&&review.audiences.includes(audience)
 &&review.wordingSha256===scriptsWordingSha256(scripts)
 &&isTrustedPreviewContext(context)&&context.owner===true
 &&context.audience===audience
 &&typeof review.locale==='string'&&Boolean(review.locale)&&context.locale===review.locale;
export const FIXED_TEXTS=Object.freeze(new Set(Object.values(SCRIPTS).map(x=>x.text)));

// Disclosure category + audience -> one fixed referral. Unknown audience is
// treated as a minor (the stricter referral).
export function safetyScriptFor(category,audience){
 const selfHarm=category==='self-harm'||category==='overdose';
 if(audience==='adult')return selfHarm?SCRIPTS.safetyAdultSelfHarm:SCRIPTS.safetyAdult;
 return selfHarm?SCRIPTS.safetyMinorSelfHarm:SCRIPTS.safetyMinor;
}
