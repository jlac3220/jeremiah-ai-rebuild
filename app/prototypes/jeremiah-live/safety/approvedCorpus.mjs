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
const GENERIC=new Set('god lord bible scripture scriptures verse verses jesus christ holy spirit church faith believe belief christian christians word words people man men says said'.split(' '));
const tokens=text=>[...new Set(normalizeQuery(text).split(/\s+/).filter(w=>w.length>2&&!STOP.has(w)))];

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
    keyTerms:new Set(tokens([standard.title,domain.title||'',domain.anchor||'',...(domain.vocabulary||[]).map(v=>v.term),...scripture.flatMap(v=>[v.reference,v.excerpt])].join(' '))),
    quotes:Object.freeze([...scripture.map(v=>v.excerpt),...anchorQuotes]),
    references:Object.freeze([...scripture.flatMap(v=>parseReferences(v.reference)),...parseReferences(domain.anchor||'')]),
   }));
  }
 }
 for(const id of Object.keys(pins))if(!byStudy.has(id))throw new CorpusManifestError('Pinned study not found: '+id);
 Object.freeze(audiences);

 const scored=(entry,query,theme)=>{
  const headline=new Set(tokens([entry.title,entry.statement].join(' ')));
  const domain=new Set(tokens([entry.domainTitle,entry.anchor].join(' ')));
  const detail=new Set(tokens([entry.scope,entry.focus,...entry.scripture.flatMap(v=>[v.reference,v.excerpt]),...entry.vocabulary.flatMap(v=>[v.term,v.definition])].join(' ')));
  const matches=query.filter(t=>headline.has(t)||domain.has(t)||detail.has(t));
  // Only the standard's KEY terms (title, domain, anchor, vocabulary terms,
  // Scripture) can establish relevance. A word that merely occurs in its
  // prose ("revelation", "foundation") cannot: "Explain the book of
  // Revelation" must not be answered from the Shema.
  const specific=matches.filter(t=>!GENERIC.has(t)&&entry.keyTerms.has(t));
  let score=matches.reduce((n,t)=>n+(headline.has(t)?6:domain.has(t)?2:1),0);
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
 function retrieve(text,{audience,limit=3}={}){
  const allowed=audiences[audience];
  if(!allowed||!allowed.length)return [];
  const query=tokens(text);const theme=inferQuestionTheme(text);
  if(!query.length&&!theme)return [];
  // A question that names a passage or a book the standard does not use as
  // evidence is about something else.
  const refs=parseReferences(text),books=bookNamesIn(text);
  const fits=entry=>refs.every(r=>referenceSupported(r,entry.references))&&books.every(b=>entry.references.some(r=>r.book===b));
  return allowed.map(id=>({entry:entries.get(id),...scored(entries.get(id),query,theme)}))
   .filter(x=>x.score>=3&&x.specific.length>0&&fits(x.entry))
   .sort((a,b)=>b.score-a.score||a.entry.id.localeCompare(b.entry.id))
   .slice(0,limit).map(x=>x.entry);
 }
 // A clause carries subject matter if it has any content word left.
 const substantive=text=>tokens(text).length>0;
 return Object.freeze({
  version:manifest.version,audiences,retrieve,substantive,
  get:(id,audience)=>audiences[audience]?.includes(id)?entries.get(id):undefined,
  size:audience=>audiences[audience]?.length||0,
 });
}
