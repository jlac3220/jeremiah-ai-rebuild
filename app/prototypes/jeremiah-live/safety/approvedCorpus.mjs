// Server-pinned approved teaching corpus (assignment #81 7383105978; owner
// decision #70 7382620140: "that is all it knows; as we add more, it knows more").
//
// The ONLY subject matter Jeremiah may teach is the set of standards listed in
// a reviewed manifest, for the learner's audience, at the exact source
// revision that was reviewed. The registry of all curriculum files is NOT the
// boundary: a standard that exists in the registry but is not in the manifest
// is unpublished and cannot be retrieved. New knowledge becomes available
// only by a reviewed manifest change (publication), never by a question.
//
// DETERMINISTIC. The manifest is chosen by the server when the session is
// created. The client, the voice model and the learner cannot name a
// standard, a corpus version or an audience. If a pinned source revision no
// longer matches the curriculum file, the corpus refuses to build (the source
// changed after review), so nothing is taught from unreviewed text.
import {normalizeQuery,inferQuestionTheme} from '../../../server/askJeremiahCore.mjs';
import {parseReferences,referenceSupported,bookNamesIn} from './scripture.mjs';

export const AUDIENCES=Object.freeze(['adult','minor']);
const STOP=new Set(('a an and are as at be been but by can could do does did for from had has have how i in into is it its me my of on or our please should so some tell than that the their them there these they this to us was were what when where which who why will with would you your about explain describe give say many any '+
 'world series today tomorrow yesterday latest current game games news create start more mean means meaning teach teaches taught talk learn know understand question jeremiah also just really very thing things okay ok thanks thank hello hi hey yes no sure amen let lets show help need want like get one').split(' '));
// Terms common to almost every Bible question: they cannot establish that a
// question is inside a particular standard by themselves.
const GENERIC=new Set('god lord bible scripture scriptures verse verses jesus christ holy spirit church faith believe belief christian christians word words people man men says said testament testaments old new'.split(' '));
// Words of spoken discourse around a question ("I have always wondered",
// "why is it important", "can you explain that again"). They carry no
// subject of their own: a clause made only of these and GENERIC words
// cannot introduce a second topic (#124). They never establish relevance.
const DISCOURSE=new Set(('important importance matter matters mattered wonder wondered wondering curious always something anything '+
 'ask asking asked again another example examples else really actually basically kind sort maybe think thought interesting interested '+
 'confused confusing clarify clear sense makes simple simply simpler briefly quick quickly little bit mind wanted great good cool awesome '+
 'wow well yeah yep umm like stuff connect connects connection relate relates related apply applies point practical personally').split(' '));
// These complete clauses express confusion without naming a second topic.
const CONVERSATION_ASIDES=new Set([
 'I don’t understand','I am confused','I’m confused','I’m trying to wrap my head around it',
 'When I read the Bible I get confused',
].map(normalizeQuery));
const JESUS_IDENTITY_QUESTION=/^(?:is jesus(?: christ)? (?:really )?god|is jesus(?: christ)? divine|was jesus(?: christ)? god)$/;
// A request for baptism accounts should surface the published narrative
// evidence before standards that only discuss the doctrine or the name.
const BAPTISM_ACCOUNTS=/\b(other|instances?|examples?|accounts?|where else)\b.*\b(baptis[em]|baptiz)\w*\b|\b(baptis[em]|baptiz)\w*\b.*\b(instances?|examples?|accounts?)\b/;
const REBAPTISM=/\bre[ -]?bapti[sz]\w*\b|\bbapti[sz]\w* (?:again|twice|a second time)\b/i;
export const asksAboutRebaptism=text=>REBAPTISM.test(text);
const EPHESUS_BAPTISM=parseReferences('Acts 19:5')[0];
const BAPTISM_ACCOUNTS_THEME={
 terms:['apostolic pattern of the new birth','baptism in the name of jesus'],
 boost:12,
};
const JESUS_IDENTITY_THEME={
 name:'jesus-identity',
 terms:['fullness of the godhead','complete deity','god manifest in the flesh','full revelation of god'],
 boost:8,
};
// Transcriber misspellings of the corpus' own Hebrew words (#124 recognition
// misses). Only these exact spellings are mapped, and "schema" only outside
// technical talk ("database schema" stays unrelated).
const TECH=/\b(database|databases|sql|json|xml|yaml|table|tables|data|api|code|markup|graphql|seo|column|columns|field|fields|file|files)\b/i;
export function liveTranscriptNormalize(text){
 let t=String(text??'');
 t=t.replace(/\b(?:sh'?ma|shmah|shemah|shemma|shamah|shamma|shima|shimah|shimma|shemaa)\b/gi,'Shema');
 if(!TECH.test(t))t=t.replace(/\bschema\b/gi,'Shema');
 return t.replace(/\b(?:ehad|achad|echod|ekhad|akhad|ehhad)\b/gi,'echad');
}
const tokens=text=>[...new Set(normalizeQuery(liveTranscriptNormalize(text)).split(/\s+/).filter(w=>w.length>2&&!STOP.has(w)))];
// "accepted" and "Accepting" are one word to the person asking. Used only
// against a standard's own title and statement.
const PERSON=new Set(['god','lord','jesus','christ']);
const family=w=>w.length>6?w.replace(/(?:ing|ed)$/,''):w;
// "The LORD is one" is the Shema's own wording; the shared Ask theme only
// recognises "god" (askJeremiahCore.mjs, unchanged here).
// Used only when the question has no other subject word (see scored()).
const lordOneTheme=text=>{
 const t=liveTranscriptNormalize(text);
 return /\blord\b/i.test(t)&&/\b(one|only|single)\b/i.test(t)?inferQuestionTheme(t.replace(/\blord\b/gi,'god')):null;
};

export class CorpusManifestError extends Error{constructor(msg){super(msg);this.code='corpus-manifest';}}

export function createApprovedCorpus({studies,manifest}){
 if(!manifest||typeof manifest.version!=='string'||!manifest.version)throw new CorpusManifestError('Corpus manifest needs a version');
 if(!Array.isArray(studies))throw new CorpusManifestError('Curriculum studies required');
 const byStudy=new Map(studies.map(s=>[s.id,s]));
 const pins=manifest.studies||{};
 const entries=new Map();
 const audiences={};
 for(const audience of AUDIENCES){
  const ids=manifest.audiences?.[audience]||[];
  if(!Array.isArray(ids))throw new CorpusManifestError('Audience list must be an array: '+audience);
  audiences[audience]=Object.freeze([...new Set(ids)]);
  for(const id of ids){
   if(entries.has(id))continue;
   const study=studies.find(s=>(s.standards||[]).some(st=>st.id===id));
   if(!study)throw new CorpusManifestError('Published standard not found: '+id);
   const pin=pins[study.id];
   if(!pin||pin.sourceSha256!==study.sourceSha256)throw new CorpusManifestError('Source revision of '+study.id+' does not match the reviewed manifest');
   const standard=study.standards.find(st=>st.id===id);
   const domain=(study.domains||[]).find(d=>d.number===standard.domain)||{};
   const scripture=(domain.scripture||[]).map(v=>Object.freeze({reference:v.reference,excerpt:v.excerpt}));
   // The domain anchor carries the fuller KJV wording of the key verse.
   const anchorQuotes=[...String(domain.anchor||'').matchAll(/["“]([^"”]+)["”]/g)].map(m=>m[1]);
   entries.set(id,Object.freeze({
    id,studyId:study.id,title:standard.title,statement:standard.statement,scope:standard.scope||'',focus:standard.focus||'',
    domainTitle:domain.title||'',anchor:domain.anchor||'',scripture:Object.freeze(scripture),
    vocabulary:Object.freeze((domain.vocabulary||[]).map(v=>Object.freeze({term:v.term,definition:v.definition}))),
    // A term from the word list that this standard's own title is about
    // ("The Holy One"). Only terms whose words are nearly all too
    // common to count: asked for by name, such a term is the subject.
    namedTerms:Object.freeze((domain.vocabulary||[]).map(v=>normalizeQuery(v.term)).filter(t=>t.includes(' ')&&tokens(t).length<2&&tokens(t).every(w=>GENERIC.has(w))&&(' '+normalizeQuery(standard.title)+' ').includes(' '+t+' '))),
    keyTerms:new Set(tokens([standard.title,domain.title||'',domain.anchor||'',...(domain.vocabulary||[]).map(v=>v.term),...scripture.flatMap(v=>[v.reference,v.excerpt])].join(' '))),
    quotes:Object.freeze([...scripture.map(v=>v.excerpt),...anchorQuotes]),
    references:Object.freeze([...scripture.flatMap(v=>parseReferences(v.reference)),...parseReferences(domain.anchor||'')]),
    // Passages the standard's own text cites (e.g. OG.9.3 scope: "Spirit of
    // God" (Gen. 1:2; Matt. 3:16)). Conversation mode only: they may be
    // NAMED, never quoted (no KJV text is approved for them here).
    textReferences:Object.freeze([standard.statement,standard.scope,standard.focus].flatMap(t=>parseReferences(String(t||''))).filter(r=>r.valid)),
   }));
  }
 }
 for(const id of Object.keys(pins))if(!byStudy.has(id))throw new CorpusManifestError('Pinned study not found: '+id);
 Object.freeze(audiences);

 const scored=(entry,query,sharedTheme,refs,altTheme,asked='')=>{
  const headline=new Set(tokens([entry.title,entry.statement].join(' ')));
  const families=new Set([...headline].filter(w=>/(?:ing|ed)$/.test(w)).map(family));
  // "I accepted Jesus" is about "Accepting Jesus"; "I accepted a job" is not.
  const aboutHim=query.some(t=>PERSON.has(t));
  const inHeadline=t=>headline.has(t)||aboutHim&&/(?:ing|ed)$/.test(t)&&families.has(family(t));
  const domain=new Set(tokens([entry.domainTitle,entry.anchor].join(' ')));
  const detail=new Set(tokens([entry.scope,entry.focus,...entry.scripture.flatMap(v=>[v.reference,v.excerpt]),...entry.vocabulary.flatMap(v=>[v.term,v.definition])].join(' ')));
  const matches=query.filter(t=>inHeadline(t)||domain.has(t)||detail.has(t));
  // Only the standard's KEY terms (title, domain, anchor, vocabulary terms,
  // Scripture) can establish relevance. A word that merely occurs in its
  // prose ("revelation", "foundation") cannot: "Explain the book of
  // Revelation" must not be answered from the Shema.
  const specific=matches.filter(t=>!GENERIC.has(t)&&entry.keyTerms.has(t));
  // A term from the standard's own vocabulary list ("echad") names its
  // subject (#124: "What does echad mean?" was not taught). It is weighted
  // up ONLY when the question has no other subject word the standard lacks,
  // so "What is the theism of Aristotle?" is not taught from the Shema.
  // The same rule holds for the two other #124 additions below.
  // Book names of references the standard cites ("1 Timothy" vs its "1 Tim.")
  // are not another subject.
  const citedBooks=new Set(tokens(refs.filter(r=>referenceSupported(r,entry.references)).map(r=>r.book).join(' ')));
  const unmatched=query.filter(t=>!matches.includes(t)&&!GENERIC.has(t)&&!DISCOURSE.has(t)&&!citedBooks.has(t));
  const narrow=!unmatched.length;
  const glossary=narrow?new Set(tokens(entry.vocabulary.map(v=>v.term).join(' '))):new Set();
  let score=matches.reduce((n,t)=>n+(inHeadline(t)?6:glossary.has(t)?3:domain.has(t)?2:1),0);
  if(query.some(t=>PERSON.has(t)&&headline.has(t))&&query.some(t=>!headline.has(t)&&inHeadline(t)))specific.push('family');
  if(entry.namedTerms.some(t=>(' '+asked+' ').includes(' '+t+' '))){score+=12;specific.push('named');}
  // A passage the standard itself cites as evidence ("Tell me about Mark
  // 12:29") is about this standard (#124). Every named reference must be
  // one of the standard's own; fits() below still checks the same.
  if(narrow&&refs.length&&refs.every(r=>referenceSupported(r,entry.references))){score+=6;specific.push('ref');}
  // "Is the LORD one?" is the Shema's own wording; the shared Ask theme
  // (askJeremiahCore.mjs, unchanged) only recognises "god".
  const theme=sharedTheme||(narrow?altTheme:null);
  if(theme){
   const label=normalizeQuery([entry.title,entry.statement,entry.domainTitle,entry.anchor].join(' '));
   const themeMatches=theme.terms.filter(t=>label.includes(normalizeQuery(t))).length;
   // A recognised subject that this standard does not teach is not covered,
   // however many generic words overlap ("How did God create the world?"
   // must not be answered from the Shema).
   if(!themeMatches)return {score:0,specific:[]};
   score+=themeMatches*theme.boost;
   return {score,specific:specific.length?specific:['theme:'+theme.name]};
  }
  return {score,specific};
 };
 // -> standards (max `limit`) that support the text, or [] (not covered).
 function retrieve(text,{audience,limit=3,allowedIds,candidates=false}={}){
  const allowed=(audiences[audience]||[]).filter(id=>!allowedIds||allowedIds.has(id));
  if(!allowed.length)return [];
  const clean=liveTranscriptNormalize(text);
  // A full title is an exact published topic, even when its own title
  // mentions a passage that is not separately included in its quotations.
  const title=normalizeQuery(clean);
  const exactTitle=title&&allowed.filter(id=>normalizeQuery(entries.get(id).title)===title);
  if(exactTitle?.length)return exactTitle.slice(0,limit).map(id=>entries.get(id));
  const query=tokens(clean);
  const theme=inferQuestionTheme(clean)||(JESUS_IDENTITY_QUESTION.test(title)?JESUS_IDENTITY_THEME:null);
  const accounts=!theme&&BAPTISM_ACCOUNTS.test(title);
  const rebaptism=!theme&&asksAboutRebaptism(clean);
  const altTheme=theme?null:lordOneTheme(clean);
  if(!query.length&&!theme&&!altTheme)return [];
  // A question that names a passage or a book the standard does not use as
  // evidence is about something else.
  const refs=parseReferences(text),books=bookNamesIn(text);
  const fits=entry=>refs.every(r=>referenceSupported(r,entry.references))&&books.every(b=>entry.references.some(r=>r.book===b));
  return allowed.map(id=>{
   const entry=entries.get(id);
   const match=scored(entry,query,theme,refs,altTheme,title);
   if(rebaptism&&entry.studyId==='NB'&&referenceSupported(EPHESUS_BAPTISM,entry.references)){
    return {entry,score:match.score+40,specific:['rebaptism']};
   }
   return {entry,...match};
  })
   .filter(x=>x.score>=3&&(candidates||x.specific.length>0)&&fits(x.entry))
   .map(x=>accounts&&x.entry.studyId==='NB'&&BAPTISM_ACCOUNTS_THEME.terms.some(term=>normalizeQuery(x.entry.domainTitle+' '+x.entry.title).includes(term))
    ?{...x,score:x.score+BAPTISM_ACCOUNTS_THEME.boost}:x)
   .sort((a,b)=>b.score-a.score||a.entry.id.localeCompare(b.entry.id))
   .slice(0,limit).map(x=>x.entry);
 }
 // A clause carries subject matter if it has any content word left.
 const substantive=text=>tokens(text).length>0;
 // A clause with no subject of its own: every content word is GENERIC or
 // spoken DISCOURSE (#124). It cannot be a second topic, and after an
 // approved answer it can only refer back to that answer.
 const contextual=text=>CONVERSATION_ASIDES.has(normalizeQuery(text))||tokens(text).every(t=>GENERIC.has(t)||DISCOURSE.has(t));
 return Object.freeze({
  version:manifest.version,audiences,retrieve,substantive,contextual,
  get:(id,audience)=>audiences[audience]?.includes(id)?entries.get(id):undefined,
  size:audience=>audiences[audience]?.length||0,
 });
}
