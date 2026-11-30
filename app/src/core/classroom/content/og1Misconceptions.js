// OG.1 misconception catalog. Every entry restates a claim that the approved
// OG.1 standards themselves name as something the learner must answer or avoid.
// No new doctrine: each entry quotes, verbatim, the standard text it comes from
// (`source.text`), and test-og1-assessment-integrity.mjs fails if that text is
// no longer in the standard. IDs are stable; do not rename them, because saved
// learner state stores them.
//
// A misconception is a claim the learner ASSERTS. A missing idea, an
// incomplete answer or a vague answer is a gap, not a misconception, and gets
// no ID. `standardIds` limits each entry to the moves that assess that standard.
const entry=(id,standardId,label,description,field,text)=>({id,standardIds:[standardId],label,description,source:{standardId,field,text}});

export const OG1_MISCONCEPTIONS=Object.freeze([
 // OG.1.1.18: The Shema as Doctrinal Foundation
 entry('OG.1.1.18:echad-compound-unity','OG.1.1.18','“Echad” as compound unity',
  'Claims that “echad” in Deuteronomy 6:4 is a compound unity (for example from “one flesh” in Genesis 2:24) that allows more than one divine person.',
  'evidence-4','Responds to the trinitarian claim that "echad" permits compound unity (citing Genesis 2:24)'),
 entry('OG.1.1.18:shema-superseded','OG.1.1.18','Shema treated as superseded',
  'Claims that the Shema is ancient Israelite religion that the New Testament replaced or moved beyond, rather than the foundation Jesus reaffirmed in Mark 12:29.',
  'scope','the Shema is not a piece of ancient Israelite religion later superseded'),
 // OG.1.2.18: Isaiah's Monotheistic Declarations
 entry('OG.1.2.18:uniqueness-among-gods-only','OG.1.2.18','Isaiah read as rank among gods only',
  'Claims that Isaiah’s declarations only rank the LORD above other gods and say nothing against more than one co-equal divine person.',
  'evidence-4','Responds to the trinitarian reading that these texts are about God\'s uniqueness among other gods (not internal structure)'),
 entry('OG.1.2.18:declarations-merely-poetic','OG.1.2.18','Isaiah’s declarations as poetry only',
  'Claims that “beside me there is no God” and the related declarations are poetic language, not theological statements about who God is.',
  'scope','these declarations are not merely poetic'),
 // OG.1.3.18: New Testament Continuity with Old Testament Monotheism
 entry('OG.1.3.18:nt-revises-monotheism','OG.1.3.18','New Testament revises the confession',
  'Claims that the New Testament introduces a more complex Godhead, revising Old Testament monotheism rather than continuing it.',
  'scope','a common confusion: that the New Testament introduces a more complex Godhead'),
 entry('OG.1.3.18:father-distinct-person','OG.1.3.18','“One God, the Father” as one of several persons',
  'Claims that 1 Corinthians 8:6 names the Father and the Lord Jesus Christ as distinct divine persons, a binitarian or trinitarian structure.',
  'evidence-4','Responds to the claim that 1 Corinthians 8:6 introduces a binitarian or trinitarian structure'),
 // OG.1.4.18: Oneness vs. Trinitarianism, the Core Distinction
 entry('OG.1.4.18:trinitarian-position-misstated','OG.1.4.18','Trinitarian position misstated',
  'States the trinitarian position inaccurately (for example as three gods) instead of as one substance/essence in three co-equal, co-eternal persons.',
  'scope','The student must be able to state the trinitarian position accurately (one substance/essence in three co-equal, co-eternal persons)'),
 entry('OG.1.4.18:prayer-not-grounded-in-incarnation','OG.1.4.18','Jesus’ prayer explained apart from the incarnation',
  'Answers “How can Jesus pray to himself?” with an account not grounded in the incarnation, for example by treating Jesus’ humanity or his prayer as not real.',
  'evidence-4','responding to the actual argument (e.g., "How can Jesus pray to himself?") with a theologically coherent answer grounded in the incarnation doctrine'),
 // OG.1.5.18: The Unity of God as Ethical and Doxological Foundation
 entry('OG.1.5.18:merely-intellectual','OG.1.5.18','Oneness as a merely intellectual position',
  'Claims that God’s oneness is only a doctrine to hold, with no bearing on worship, ethics, mission or community.',
  'evidence-4','Responds to the charge that Oneness theology is merely an intellectual position'),
 entry('OG.1.5.18:divided-allegiance','OG.1.5.18','Divided allegiance treated as compatible',
  'Claims that confessing one God is compatible with divided worship or divided moral allegiance.',
  'scope','a divided God could permit divided loyalty'),
]);

// Entries that apply to a move: those tied to one of the move's standards.
// Entries without standardIds (older single-standard lessons) apply lesson-wide.
export function applicableMisconceptions(catalog,move){
 const moveStandards=new Set(move?.standardIds||[]);
 return (catalog||[]).filter(item=>!item.standardIds?.length||item.standardIds.some(id=>moveStandards.has(id)));
}
