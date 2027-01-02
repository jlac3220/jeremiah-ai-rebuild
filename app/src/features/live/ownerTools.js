// Everything the owner runs the app with, in the order he's likely to need it.
// [id, name, what it's for, where it opens]. A group with a line of its own stays folded.
export const OWNER_TOOLS=[
 ['Your people',[
  ['feedback','What people said','Their recordings and calls about the app'],
  ['people','Invite people','Send an invitation or change someone’s minutes','#people'],
  ['how','How it works page','What an invited person sees first','#how-it-works']]],
 ['Teach and study',[
  ['teach','Teach One God','Slides, teacher’s guide, handout and quiz for lesson 1','#teach'],
  ['library','Search your library','Every sermon, book and study, by standard, verse or preacher','#library'],
  ['extract','Get ideas from a link','Sermons, podcasts, pages, PDFs and books','#extract']]],
 ['What he says',[
  ['basic','Approve his answers','The questions people ask most, for Basic'],
  ['coaching','What you’ve taught him','Your guidelines from Coach him']]],
 ['Costs',[
  ['credit','OpenAI credit','Add credit or see what’s left','https://platform.openai.com/settings/organization/billing/overview'],
  ['usage','OpenAI usage','What each day has cost','https://platform.openai.com/usage']]],
 ['Test him',[
  ['questions','Ask him 20 questions','See if he reads the right standards'],
  ['ways','One answer, three ways','Hear recorded and fresh side by side'],
  ['ending','When time runs out','Hear how he closes a call'],
  ['voice','Try another voice','Compare Cedar with the others'],
  ['read','Hear him read John 3','Record it and save it']],'Questions, voices and how he closes a call'],
];
export const toolName=id=>OWNER_TOOLS.flatMap(([,r])=>r).find(r=>r[0]===id)?.[1]||'';
