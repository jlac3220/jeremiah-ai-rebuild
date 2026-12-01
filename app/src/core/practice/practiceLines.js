// Every sentence Jeremiah can say in practice. The set is finite and derived
// from the practice items, so each line can be pre-generated once as an Ash
// clip and allow-listed exactly. The engine never speaks free text, never
// repeats a learner's words aloud, and never synthesizes anything new.

export const FIXED_LINES=Object.freeze({
 welcome:'Let us practice Scripture together. I will say a reference. When I stop, say the verse.',
 exact:'Word for word. Well done.',
 close:'Very close. Listen, then try again.',
 notYet:'Not quite yet. Listen, then try again.',
 clarify:'I was not sure I heard every word clearly. Please say it once more, slowly.',
 unclear:'I could not hear that clearly enough to check it. We will come back to this verse.',
 noSpeech:'I did not hear anything. When I stop, say the verse.',
 waiting:'I will wait here. Tap Resume when you are ready.',
 yourTurn:'Now you say it.',
 moveOn:'That one needs more practice. We will come back to it soon.',
 done:'That is the end of this round. Well done.',
});

export const promptLine=item=>item.excerpt?`From ${item.spokenReference}, say the words we learned.`:`Say ${item.spokenReference}.`;
export const hintFirstPhraseLine=item=>`It begins: ${item.phrases[0]}`;
// Hint 2 replays the verse up to and including the first missed phrase.
export const hintThroughLine=(item,phraseIndex)=>`Listen: ${item.phrases.slice(0,Math.max(1,Math.min(item.phrases.length,phraseIndex+1))).join(' ')}`;
// A learner-chosen passage of several verses is called a passage; lesson lines are unchanged.
export const hintFullLine=item=>`${item.excerpt?'Here are the words.':item.passage&&item.verseCount>1?'Here is the whole passage.':'Here is the whole verse.'} ${item.kjvText}`;

export function allPracticeLines(items){
 const lines=new Set(Object.values(FIXED_LINES));
 for(const item of items){
  lines.add(promptLine(item));
  lines.add(hintFirstPhraseLine(item));
  for(let i=0;i<item.phrases.length;i++)lines.add(hintThroughLine(item,i));
  lines.add(hintFullLine(item));
 }
 return Object.freeze([...lines]);
}
