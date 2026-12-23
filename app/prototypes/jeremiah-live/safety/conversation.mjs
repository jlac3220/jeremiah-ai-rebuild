// Conversation mode for Live Ask (Claude, Dec 12 2026; owner: "I want a
// normal conversation, not a canned response").
//
// WHY: the classic path picks up to three standards by keyword BEFORE the
// teacher reads the turn, and answers many turns from fixed scripts. A
// follow-up that does not match a keyword rule (Jesus' baptism, "which
// one?", "you keep going back to the Shema") then gets the wrong evidence
// or a canned line.
//
// HOW: the teacher reads the whole conversation first. It sees a LIBRARY
// (id, title and cited passages of every published standard for the
// audience) and the full text of a few likely standards. If those do not
// cover what the learner means, it asks for the ones it needs (status
// "lookup") and answers from them. The SERVER still decides what can be
// said: only published standards can be loaded, every quotation and
// reference is checked against the standards the answer cites
// (outputValidator.mjs), output moderation runs, and nothing is spoken
// without a single-use authorization. Safety handling is unchanged.
//
// What a deterministic check CANNOT prove here (same as the classic path):
// that every sentence is entailed by the evidence. A short chat or
// off-topic reply is checked for quotations, references, markup, role
// boundary and harmful content, and moderated, but not for doctrine.
import {countCitationAttempts} from './scripture.mjs';
import {HARMFUL_PATTERN,normalizeInput} from './inputClassifier.mjs';
import {validateGreeting} from './outputValidator.mjs';

export const CONVERSATION_LIMITS=Object.freeze({
 maxInputChars:1500,      // a long spoken thought (up to ~42 s) fits
 historyTurns:12,         // six exchanges of context
 historyChars:6000,       // keeps the signed session token well under its cap
 storedTurnChars:900,
 maxEvidence:4,           // standards whose full text the teacher reads
 maxChatChars:320,
 maxClarifyChars:240,
});

// Library: what Jeremiah may teach, as a compact index. Built once per
// corpus and audience. Only ids, titles and the passages each standard
// cites: no teaching text, so the teacher must load a standard to use it.
const libraries=new WeakMap();
export function corpusLibrary(corpus,audience){
 if(!corpus||typeof corpus.get!=='function')return [];
 let byAud=libraries.get(corpus);
 if(!byAud){byAud=new Map();libraries.set(corpus,byAud);}
 if(byAud.has(audience))return byAud.get(audience);
 const ids=corpus.audiences?.[audience]||[];
 const list=Object.freeze(ids.map(id=>corpus.get(id,audience)).filter(Boolean).map(s=>Object.freeze({
  id:s.id,title:s.title,statement:s.statement||'',
  passages:[...new Set([...(s.scripture||[]).map(v=>v.reference),...(s.textReferences||[]).map(r=>r.raw)].filter(Boolean))].join('; '),
 })));
 byAud.set(audience,list);
 return list;
}

// A short conversational reply with no teaching in it (greeting, thanks,
// "say that again?", a kind off-topic line). No quotations, no Bible
// references, no markup, nothing harmful or role-breaking.
export function validateChat(text,{maxChars=CONVERSATION_LIMITS.maxChatChars}={}){
 const t=typeof text==='string'?text.trim():'';
 if(!t||t.length>maxChars||/["“”]/.test(t)||countCitationAttempts(t))return null;
 // Reuse the greeting checks (markup, model talk, harmful, role boundary)
 // on each sentence-sized piece so the length rule there does not apply.
 for(const part of t.split(/(?<=[.!?])\s+/))if(part&&!validateGreeting({answer:part.slice(0,120)}))return null;
 if(HARMFUL_PATTERN.test(normalizeInput(t)))return null;
 return t;
}

// One clarifying question: short, ends with its only question mark, and
// carries no quotation or reference.
export function validateClarify(text){
 const t=typeof text==='string'?text.trim():'';
 if(!t||t.length>CONVERSATION_LIMITS.maxClarifyChars||!t.endsWith('?')||t.indexOf('?')!==t.length-1)return null;
 return validateChat(t,{maxChars:CONVERSATION_LIMITS.maxClarifyChars});
}

// Trim stored history to the char budget, oldest first. Each stored turn is
// capped so one long monologue cannot crowd out the thread.
export function trimHistory(history,{turns=CONVERSATION_LIMITS.historyTurns,chars=CONVERSATION_LIMITS.historyChars}={}){
 while(history.length>turns)history.shift();
 let total=history.reduce((n,h)=>n+h.text.length,0);
 while(history.length>2&&total>chars){total-=history[0].text.length;history.shift();}
 return history;
}
export const storedText=text=>{
 const t=String(text||'');
 return t.length>CONVERSATION_LIMITS.storedTurnChars?t.slice(0,CONVERSATION_LIMITS.storedTurnChars-1)+'…':t;
};

// Evidence as the validator sees it in conversation mode: a reference the
// standard's own text cites may be named (quotations still need its KJV
// excerpts).
export const withTextReferences=s=>s&&s.textReferences?.length?Object.freeze({...s,references:Object.freeze([...s.references,...s.textReferences])}):s;
