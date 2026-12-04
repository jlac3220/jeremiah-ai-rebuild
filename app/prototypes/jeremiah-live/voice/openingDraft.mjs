// DRAFT warm opening for Jeremiah Live (#125, assignment #81 7423297397).
//
// STATUS: DRAFT FOR OWNER REVIEW. NOT WIRED IN. The route still opens with
// the owner-approved fixed script SCRIPTS.identityNotice (safety/scripts.mjs),
// whose wording is bound to the approval by SCRIPT_REVIEW.wordingSha256.
// Replacing it changes that hash and closes the script gate until the owner
// approves the exact new wording and independent review accepts it (#125:
// "Any change to the reviewed safety script needs its normal review").
//
// Every candidate keeps the three things the approved notice says, in the
// first sentence or two, before any teaching (#70 7382869294: "make AI
// identity and limitations clear before voice sessions"):
//   1. Jeremiah is an AI teaching tool;
//   2. not a person, a counselor or an emergency service;
//   3. teaches only from the approved lessons.
// Warmth comes from a greeting, plain words and an inviting first question.
// It never comes from simulated feeling or attachment. "I'm glad you're here",
// "I care about you" and "your friend" were considered and left out, because
// the role boundary forbids implying feelings or companionship.
import {SCRIPTS,scriptsWordingSha256} from '../safety/scripts.mjs';

const c=(id,text,note)=>Object.freeze({id,text,note});
export const OPENING_CANDIDATES=Object.freeze([
 c('warm-a','Hello, I’m Jeremiah, an AI teaching tool. I’m not a person, a counselor or an emergency service, and I teach only from the approved lessons. What would you like to understand better today?',
  'Recommended. Greeting first, identity and limits in two short sentences, then an open, inviting question. About 12 seconds at normal speed (estimate).'),
 c('warm-b','Hi, I’m Jeremiah. I’m an AI teaching tool, not a person, a counselor or an emergency service. I teach only from the approved lessons, so let’s learn together. Where would you like to start?',
  'Slightly more conversational ("Hi", "let’s learn together"). "Together" describes the lesson, not a relationship.'),
 c('warm-c','Hello, I’m Jeremiah, an AI teaching tool. I teach only from the approved lessons, and I’m not a person, a counselor or an emergency service. Today we can look at the Shema, Israel’s great confession that God is one. What would you like to ask first?',
  'Names the current Live topic. It must change if Live ever covers more than OG.1.1.18.'),
]);
export const RECOMMENDED_OPENING='warm-a';

// The wording fingerprint the owner's approval would have to name if a
// candidate replaced identityNotice (same id, same position, new text).
export function wordingSha256IfAdopted(candidateId){
 const cand=OPENING_CANDIDATES.find(x=>x.id===candidateId);
 if(!cand)throw new Error('unknown opening candidate');
 return scriptsWordingSha256({...SCRIPTS,identityNotice:Object.freeze({...SCRIPTS.identityNotice,text:cand.text})});
}

// The identity and limit elements every opening must keep (checked in tests).
export const REQUIRED_OPENING_ELEMENTS=Object.freeze([
 /\bAI teaching tool\b/,
 /\bnot a person\b/,
 /\bcounselor\b/,
 /\bemergency service\b/,
 /\b(only teach|teach only) from the approved lessons\b/,
]);
