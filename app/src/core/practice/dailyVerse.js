// Today's Verse and topic suggestions for Practice with Jeremiah (prototype).
// Curation is a list of REFERENCES only. Text is never written here:
//  - "standard" passages take their text verbatim from a lesson's canonical
//    KJV passages (brain.requiredScripture marked "KJV.", whole verses only);
//  - every other passage is loaded from the KJV source behind Bible Support
//    when the learner opens it.
// Today's Verse is drawn only from standard passages, so it is always
// available, needs no network, and is stable for the learner's local day.
// The topic list is a suggestion for Jacob's review, not doctrine.
import OG_1_LESSON from '../classroom/content/OG_1_LESSON.js';
import NB_1_1_18 from '../classroom/content/NB_1_1_18.js';
import {practiceItemsFromLesson} from './practiceSource.js';
import {parsePassage} from './scripturePassage.js';

// Whole KJV verses already carried by the standards (excerpts excluded): the
// lesson's required Scripture plus the passages its teaching moves quote.
// OG.1 required passages keep their existing ids, so lesson practice and
// Today's Verse share one schedule and the same pre-generated Ash clips.
function standardItemsOf(lesson){
 const standardId=lesson.id||lesson.standardId;
 const moves=(lesson.instructionalMoves||[]).flatMap(m=>m.scripture||[]);
 return practiceItemsFromLesson({standardId,brain:{requiredScripture:[...(lesson.brain?.requiredScripture||[]),...moves]}});
}
const STANDARD_ITEMS=new Map();
for(const item of [OG_1_LESSON,NB_1_1_18].flatMap(standardItemsOf))if(!item.excerpt&&!STANDARD_ITEMS.has(item.reference))STANDARD_ITEMS.set(item.reference,item);
export const standardItem=reference=>STANDARD_ITEMS.get(reference)||null;

export const PRACTICE_TOPICS=Object.freeze([
 {id:'one-true-god',label:'One True God',refs:['Deuteronomy 6:4','1 Timothy 2:5','Ephesians 4:5-6','John 1:1','Mark 12:29']},
 {id:'salvation',label:'Salvation',refs:['Romans 6:23','Acts 4:12','Isaiah 45:22','John 3:16']},
 {id:'repentance',label:'Repentance',refs:['Acts 2:38','Acts 3:19','Romans 3:23','1 John 1:9']},
 {id:'faith',label:'Faith',refs:['Hebrews 11:6','Romans 10:17','Hebrews 11:1']},
 {id:'prayer',label:'Prayer',refs:['Philippians 4:6','1 Thessalonians 5:17','Luke 22:42']},
 {id:'peace',label:'Peace',refs:['John 14:27','Isaiah 26:3','Philippians 4:7']},
 {id:'strength',label:'Strength',refs:['Isaiah 40:31','Philippians 4:13','Psalm 46:1']},
 {id:'love',label:'Love and obedience',refs:['Deuteronomy 6:5','John 14:15']},
].map(t=>Object.freeze({...t,refs:Object.freeze(t.refs)})));

// A suggestion: {reference, topic, item?} (item present = standard text).
export function topicSuggestions(topicId){
 const topic=PRACTICE_TOPICS.find(t=>t.id===topicId);
 if(!topic)return [];
 return topic.refs.map(reference=>({reference,topic:topic.label,item:standardItem(reference),selection:parsePassage(reference)}));
}

// Devotional order for the daily rotation (standard passages only).
export const DAILY_REFERENCES=Object.freeze(['Deuteronomy 6:4','Isaiah 45:22','John 1:1','Romans 6:23','1 Timothy 2:5','Ephesians 4:5-6','Deuteronomy 6:5','Mark 12:29','Luke 22:42']);
const DAILY_ITEMS=DAILY_REFERENCES.map(standardItem).filter(Boolean);
const topicOf=reference=>PRACTICE_TOPICS.find(t=>t.refs.includes(reference))?.label||null;

// Local calendar day, so the verse changes at the learner's midnight.
export function localDayNumber(date=new Date()){
 return Math.floor(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/86400000);
}
export function todaysVerse(date=new Date()){
 const item=DAILY_ITEMS[((localDayNumber(date)%DAILY_ITEMS.length)+DAILY_ITEMS.length)%DAILY_ITEMS.length];
 return {item,topic:topicOf(item.reference)};
}
