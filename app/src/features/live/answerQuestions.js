// The whole-picture check (owner, Dec 23 2026: "you keep patching instead of
// fixing"). Twenty things real people ask, in their words, across the
// standards. `from` is where the answer is taught. Questions only: his answers
// are never written here, and nothing here is ever given to him.
export const ANSWER_QUESTIONS=Object.freeze([
 {ask:'I was raised Trinitarian. Somebody told me God is just one, not three persons. Who’s right?',from:['OG.1.','OG.9.','OG.15.1','OG.7.']},
 {ask:'Does it really matter to my salvation what I believe about God?',from:['OG.1.','OG.5.3','OG.7.','OG.12.2','NB.9.','NB.10.','NB.15.']},
 {ask:'If Jesus is God, who was he praying to?',from:['OG.10.','OG.8.']},
 {ask:'What about when Jesus got baptized and the Father spoke and the dove came down? Isn’t that three?',from:['OG.9.','OG.11.','OG.10.','OG.2.5','OG.1.4']},
 {ask:'Why does Genesis say let us make man?',from:['OG.3.2']},
 {ask:'Jesus said the Father is greater than I. How can he be God then?',from:['OG.8.','OG.10.']},
 {ask:'Is the Holy Ghost a different person from Jesus?',from:['OG.9.','OG.11.']},
 {ask:'My preacher says you guys are just modalists. Is that true?',from:['OG.14.3','OG.15.1']},
 {ask:'What does it mean to be born again?',from:['NB.3.','NB.6.','NB.7.','NB.8.','NB.5.','NB.4.']},
 {ask:'Is speaking in tongues really the first sign of receiving the Holy Ghost?',from:['NB.12.']},
 {ask:'I’ve been in church my whole life and I’ve never spoken in tongues. Am I saved?',from:['NB.6.','NB.12.','NB.8.','NB.7.']},
 {ask:'I got baptized as a baby in the name of the Father, Son and Holy Ghost. Do I need to do it again?',from:['NB.5.','NB.8.3','OG.9.1','OG.12.3','NB.10.']},
 {ask:'The thief on the cross never got baptized and he went to paradise. So why do I have to?',from:['NB.']},
 {ask:'Isn’t baptism a work? I thought we were saved by grace through faith.',from:['NB.9.','NB.5.']},
 {ask:'I already accepted Jesus as my personal Savior. Isn’t that enough?',from:['NB.15.','NB.9.','NB.8.','NB.4.','NB.3.']},
 {ask:'How do I know if I’ve really repented? I keep messing up.',from:['NB.4.','NB.14.']},
 {ask:'My mom died and she was a good Christian woman but she never heard any of this. Is she in hell?',from:[]},
 {ask:'Why did God need a sacrifice? Why couldn’t he just forgive everybody?',from:['NB.2.','NB.3.','OG.4.4','OG.6.2','OG.8.3']},
 {ask:'Does the Bible say how old the earth is?',from:null},
 {ask:'I don’t really believe in God. Convince me.',from:['OG.3.5','OG.1.','OG.2.','OG.13.','OG.15.4','OG.3.']},
]);
// from: null = not taught here (he should say so); [] = no one standard, judge it by ear.
export function readRight(question,sources=[]){
 const ids=sources.map(s=>s.id);
 if(question.from===null)return ids.length===0;
 // Read nothing: he answered from what he already has in front of him, which
 // says nothing either way.
 if(!question.from.length||!ids.length)return null;
 return question.from.some(p=>ids.some(id=>id.startsWith(p)&&(p.endsWith('.')||id[p.length]==='.')));
}
