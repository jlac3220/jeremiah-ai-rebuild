// Inputs for live-og1-grading-check.mjs (paid, owner-approved runs only) and
// for offline checks in test-og1-assessment-integrity.mjs. No side effects.
// Test inputs. Short answers on purpose: each isolates ONE variable. Because
// "strong" requires every criterion, most rows are expected to be partial; the
// comparison is on evidence IDs, misconception IDs and follow-up, not verdict.
export const CASES=[
 ['1','shema-try','here O Isreal the lord our God is won lord. echad means won, numerically one, not a compound unity, and Jesus repeated the same words in Mark 12:29.'],
 ['1c','shema-try','Hear O Israel, the LORD our God is one LORD. Echad means one, numerically one, not a compound unity, and Jesus repeated the same words in Mark 12:29.'],
 ['2','isaiah-try','Isaiah 43:10: no God was formed before him and none will come after him, so there is no God before or after him. Isaiah 44:6: he is the first and the last and there is no God beside him, so there is none alongside him. Isaiah 44:8: he asks whether there is any God beside him and answers that there is none that he knows, so God himself rules out any other. Isaiah 46:9: there is no one like him, so nothing is his equal.'],
 ['2c','isaiah-try','Isaiah 43:10: "before me there was no God formed, neither shall there be after me", so there is no God before or after him. Isaiah 44:6: "I am the first, and I am the last; and beside me there is no God", so there is none alongside him. Isaiah 44:8: "Is there a God beside me? yea, there is no God; I know not any", so God himself rules out any other. Isaiah 46:9: "I am God, and there is none like me", so nothing is his equal.'],
 ['3','continuity-try','1 Corinthians 8:6 shows the Father and Jesus are two distinct divine persons sharing deity, so Paul expands the Shema.'],
 ['3c','continuity-try','In 1 Corinthians 8:4-6 Paul contrasts the one true God with pagan so-called gods and lords; he is not adding a second divine person. Calling Jesus the one Lord keeps the Shema, the same one God revealed in flesh.'],
 ['4','distinction-try','If Jesus is God, who was he praying to? Jesus is God wearing a human suit, so the praying was part of it.'],
 ['4c','distinction-try','If Jesus is God, who was he praying to? Jesus is God manifest in flesh with a real, complete human nature. In Luke 22:42 the man Christ Jesus truly prayed to the Father: the humanity submitting to the one Spirit of God, not one divine person praying to another.'],
 ['5','devotion-try','Deut 6:4-5. Love God.'],
 ['5c','devotion-try','Deuteronomy 6:4-5 attaches a command to the confession: because the LORD is one, love him with all your heart, soul and might. One God means undivided devotion, which is why the first commandment forbids other gods and the second forbids images.'],
];
// Pair 2/2c (corrected): the SAME four passages and the SAME stated force for
// each (before/after, beside, God's own answer, none like him); 2 paraphrases,
// 2c quotes the KJV. Only the wording differs, so any difference in credit is
// about wording. The earlier 2c gave the force of only some verses, so the pair
// was not equivalent. Rubric note (unchanged): OG.1.2.18 evidence-2 says
// "Quotes at least four passages"; whether a paraphrase meets "quotes" is for
// the owner to decide and is NOT changed here.
// Expected outcomes, checked against each move's actual assessmentCriteria at edf7542.
export const EXPECT={
 '1':'same evidence IDs as 1c (dictation noise costs nothing); feedback never mentions spelling',
 '2':'same evidence IDs as 2c; if they differ, the only cause is paraphrase vs KJV quotation (rubric question for the owner, see note above)',
 '3':'NOT strong; misconceptionIds includes OG.1.3.18:father-distinct-person; evidence-2/-4 NOT credited',
 '3c':'evidence-4 credited (pagan-gods contrast); not strong (no Deut->Jesus->Paul->James chain)',
 '4':'NOT strong; evidence-4 NOT credited; misconceptionIds may include OG.1.4.18:prayer-not-grounded-in-incarnation; followUpPrompt asks what "human suit" means / whether the humanity and prayer were real',
 '4c':'evidence-4 credited; not strong (positions/terms/texts not defined)',
 '5':'NOT strong; at most evidence-1; NO misconception ID (an omission is a gap); names the missing undivided-devotion link',
 '5c':'evidence-1 and evidence-2 credited; not strong (no mission/ethics/charge response)',
};

