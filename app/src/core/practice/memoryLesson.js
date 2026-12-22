// Scripture memory lesson (owner, Dec 14 2026): Practice opens on one verse,
// and one tap starts a short lesson for it.
//
//   see    The KJV verse on screen, with Jeremiah's reading when a clip exists.
//   order  Put the shuffled words back in order. Practice only; never graded.
//   build  Phrase by phrase, from memory. Round k hides phrases 1..k+1 and
//          the learner says or types them together; the rest stays visible.
//   whole  Only the reference. Say the whole verse. A miss shows the phrase
//          that was missed, then one more try.
//   done   First clean recall with no help = "Learned today". Later days
//          confirm it (masteryEvidence.js spaces them: next day, then 3 days).
//
// A verse already learned and due again starts at `whole` (review).
// Voice and typing go through the same steps and count the same.
// `path` lessons use every step as one continuous run (owner, Dec 22 2026:
// "the flow doesn't make a lot of sense"). Reviews keep only `whole`.
// Every Scripture word shown or quoted comes from the item's KJV text; the
// coaching lines are fixed templates around those words.
import {withCurrentPhrases} from './practiceSource.js';
import {checkRecall} from './speechAmbiguity.js';
import {countsAsDue,passageKey} from './masteryEvidence.js';

export const LESSON_KEY='jeremiah.practice.lesson.v1';
const DAY=86400000;

export const phrasesFor=item=>Array.isArray(item?.phrases)&&item.phrases.length?item.phrases:[String(item?.kjvText||'')];
const joinPhrases=list=>list.join(' ');
const bare=t=>String(t).replace(/[,;:.?!]+$/,'');
const norm=t=>String(t).toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9\s]/g,' ').replace(/\s+/g,' ').trim();
// How many whole phrases the answer gets right from the start.
export function phrasesRightFromStart(item,text){
 const said=norm(text),p=phrasesFor(item);
 let m=0;
 while(m<p.length&&said.startsWith(norm(joinPhrases(p.slice(0,m+1)))))m++;
 return m;
}

// A sub-item for checking only the hidden phrases of a build round.
export function buildTarget(item,k){
 const phrases=phrasesFor(item).slice(0,k+1);
 return {...item,kjvText:joinPhrases(phrases),phrases};
}

export function startLesson(item,{review=false,phrasesKnown=0,path=false,seen=false,ordered=false,fromMemory=false}={}){
 const n=phrasesFor(item).length;
 const k=Math.max(0,Math.min(n-1,phrasesKnown));
 // Picking up a verse in progress skips straight to the next hidden phrase.
 const base={review,k,n,tries:0,helped:false,feedback:null,result:null,startAt:k};
 if(!path||review)return {stage:review?'whole':k>0?'build':'see',...base};
 // On the path a finished step is not repeated; a one-phrase verse has no build step.
 const next=n>1?'build':'whole';
 return {stage:fromMemory?'whole':k>0?next:ordered?next:seen?'order':'see',...base,path:true,ordered:ordered||k>0,fromMemory,hint:false};
}

// What the screen shows for each phrase in a build round.
export function buildView(item,state){
 return phrasesFor(item).map((text,i)=>({text,hidden:i<=state.k}));
}

const said=(diffs)=>diffs.slice(0,3).map(d=>d.type==='changed'?`“${d.expected}” (heard “${d.given}”)`:d.type==='missing'?`“${d.expected}” (missing)`:`“${d.given}” (extra)`).join(' · ');

// Coaching in Jeremiah's words; quoted words come only from the KJV text.
export function coachLine(item,state){
 const p=phrasesFor(item);
 if(state.path&&state.stage==='see')return 'Read it out loud once. Then we’ll take the words away a little at a time.';
 if(state.stage==='order')return 'Put it back together. Tap the words in order.';
 if(state.stage==='see')return 'Read it and listen. Then we’ll build it from memory, one phrase at a time.';
 if(state.stage==='build'){
  if(state.feedback?.kind==='miss')return 'Close. Look at what you missed, then try those words again.';
  if(state.k===0)return 'The first phrase is hidden. Say it or type it from memory.';
  return `You’ve got “${bare(p[state.k-1])}”. Now say it from the start, through the next phrase.`;
 }
 if(state.stage==='whole'){
  const f=state.feedback;
  if(f?.kind==='miss'){
   if(f.missedPhrase>0)return `You’ve got “${bare(joinPhrases(p.slice(0,f.missedPhrase)))}”. The next part is “${bare(p[f.missedPhrase])}”. Now start there and see if you can finish the verse.`;
   return `It begins “${bare(p[0])}”. Take a breath and try the whole verse again.`;
  }
  return state.review?'Can you still say it? Only the reference is on screen.':'Now the whole verse. Only the reference is on screen.';
 }
 if(state.result==='learned')return state.review?'Still there, word for word. I’ll bring it back again later.':'Learned today. I’ll bring it back tomorrow to make sure it sticks.';
 if(state.result==='helped')return 'You got there with help. I’ll bring it back so you can say it on your own.';
 return 'Not yet, and that’s how memory grows. We’ll build it again next time.';
}

// event: {type:'continue'} | {type:'answer',text,source,confidence} | {type:'again'}
export function reduceLesson(item,state,event){
 const p=phrasesFor(item);
 if(state.path&&event.type==='continue'&&state.stage==='see')return {...state,stage:'order',feedback:null};
 if(event.type==='ordered'&&state.stage==='order')return {...state,stage:p.length>1?'build':'whole',ordered:true,feedback:null};
 // First letters are help: a whole verse said with them comes back sooner.
 if(event.type==='hint'&&(state.stage==='build'||state.stage==='whole'))return {...state,hint:true,helped:state.helped||state.stage==='whole'};
 if(event.type==='continue'&&state.stage==='see')return {...state,stage:p.length>1?'build':'whole',feedback:null};
 if(event.type==='again')return state.path||state.review?startLesson(item,{path:true,seen:true,ordered:p.length>1}):startLesson(item,{review:false,phrasesKnown:0});
 if(event.type!=='answer')return state;
 if(state.stage==='build'){
  const check=checkRecall(buildTarget(item,state.k),event.text,{source:event.source,confidence:event.confidence});
  if(check.status==='empty')return {...state,feedback:{kind:'empty'}};
  if(check.status==='exact'||check.status==='ambiguous'){
   const k=state.k+1;
   return k>=state.n?{...state,stage:'whole',k:state.n,hint:false,feedback:null}:{...state,k,hint:false,feedback:{kind:'ok'}};
  }
  return {...state,feedback:{kind:'miss',diff:said(check.differences)}};
 }
 if(state.stage==='whole'){
  const check=checkRecall(item,event.text,{source:event.source,confidence:event.confidence});
  if(check.status==='empty')return {...state,feedback:{kind:'empty'}};
  if(check.status==='exact')return {...state,stage:'done',result:state.helped?'helped':'learned',feedback:null};
  if(check.status==='ambiguous')return {...state,feedback:{kind:'unclear',diff:said(check.differences)}};
  const missedPhrase=Math.min(p.length-1,phrasesRightFromStart(item,event.text));
  if(state.tries>=1)return {...state,stage:'done',result:'missed',feedback:{kind:'miss',diff:said(check.differences),missedPhrase}};
  return {...state,tries:state.tries+1,helped:true,feedback:{kind:'miss',diff:said(check.differences),missedPhrase}};
 }
 return state;
}

// The path as the learner sees it, on the verse card and inside the lesson.
export const PATH_STEPS=Object.freeze([['see','Read'],['order','Order'],['build','Fill in'],['whole','Say it']]);
export const pathSteps=item=>PATH_STEPS.filter(([id])=>id!=='build'||phrasesFor(item).length>1);
// Where one tap on the card takes the learner.
export function nextPathStep(item,{phrasesKnown=0,ordered=false}={}){
 const n=phrasesFor(item).length;
 if(n>1&&phrasesKnown>=n)return 'whole';
 if(phrasesKnown>0||ordered)return n>1?'build':'whole';
 return 'order';
}
// First letters only, keeping the KJV punctuation.
export const firstLetters=t=>String(t).replace(/([A-Za-z])[A-Za-z’']*/g,'$1');

// The outcome recorded for spacing and mastery (masteryEvidence.js).
export function lessonOutcome(state){
 if(state.result==='learned')return {result:'exact',hints:0};
 if(state.result==='helped')return {result:'exact',hints:1};
 if(state.result==='missed')return {result:'learning',hints:1};
 return null;
}

// ---------- the verse Practice opens on ----------
export const emptyLessonStore=()=>({version:1,current:null,items:{}});
export function loadLessonStore(storage){
 try{
  const v=JSON.parse(storage?.getItem(LESSON_KEY)||'null');
  if(v?.version===1&&v.items&&typeof v.items==='object'){
   const items={};
   for(const [k,e] of Object.entries(v.items)){const now=withCurrentPhrases(e?.item,e?.phrasesKnown||0);items[k]=e?.item?{...e,item:now.item,phrasesKnown:now.known}:e;}
   return {current:null,...v,items};
  }
 }catch{/* fall through */}
 return emptyLessonStore();
}
export function saveLessonStore(storage,store){try{storage?.setItem(LESSON_KEY,JSON.stringify(store));}catch{/* optional */}}
const snap=item=>({id:item.id,reference:item.reference,spokenReference:item.spokenReference,kjvText:item.kjvText,phrases:[...phrasesFor(item)],excerpt:Boolean(item.excerpt),passage:Boolean(item.passage),verseCount:item.verseCount||1,sourceId:item.sourceId||null,source:item.source||null});
export function rememberLesson(store,item,state,now=Date.now()){
 const key=passageKey(item);
 const prev=store.items[key];
 // Going straight to "say it" is not proof that the phrases were built.
 const known=state.fromMemory?(state.stage==='done'&&state.result!=='missed'?state.n:0):state.stage==='done'||state.stage==='whole'?state.n:state.k;
 const phrasesKnown=Math.max(prev?.phrasesKnown||0,known);
 return {...store,current:key,items:{...store.items,[key]:{item:{...snap(item),source:item.source||prev?.item?.source||null},phrasesKnown,...(state.ordered||prev?.ordered?{ordered:true}:{}),updatedAt:now}}};
}

// One verse and its state, in this order: a learned verse due for review,
// then the verse in progress, then the suggestion (today's verse or the next
// lesson verse not yet started).
// only(key): which verses this card may show. The main card is the current
// lesson's verse list (owner, Dec 14 2026: "should it be from the current
// lesson … that's the main card"); verses picked elsewhere get their own row.
export function pickFocus({ledger,store,suggestions=[],now=Date.now(),only=()=>true}){
 const entries=Object.entries(ledger.items||{}).filter(([k])=>only(k));
 const due=entries.filter(([,e])=>(e.streak.length&&!e.masteredAt&&countsAsDue(e.streak,now))||(e.masteredAt&&e.review))
  .sort((a,b)=>lastOf(a[1])-lastOf(b[1]));
 if(due.length){const [key,e]=due[0];return {key,item:e.item,status:'due',since:lastOf(e)};}
 const started=k=>{const e=ledger.items?.[k];return Boolean(e&&(e.streak.length||e.masteredAt));};
 const building=Object.entries(store.items||{}).filter(([k])=>only(k)&&!started(k))
  .sort((a,b)=>(b[0]===store.current)-(a[0]===store.current)||(b[1].updatedAt||0)-(a[1].updatedAt||0));
 if(building.length&&(building[0][0]===store.current||!suggestions.length||building[0][1].phrasesKnown>0)){
  const [key,cur]=building[0];return {key,item:cur.item,status:'building',phrasesKnown:cur.phrasesKnown};
 }
 for(const item of suggestions){
  const key=passageKey(item);
  if(!only(key))continue;
  if(!started(key))return {key,item,status:'new',phrasesKnown:store.items[key]?.phrasesKnown||0};
 }
 const waiting=entries.filter(([,e])=>e.streak.length&&!e.masteredAt).sort((a,b)=>nextDue(a[1])-nextDue(b[1]))[0];
 if(waiting)return {key:waiting[0],item:waiting[1].item,status:'waiting',nextAt:nextDue(waiting[1])};
 return null;
}
const lastOf=e=>e.streak[e.streak.length-1]||e.review?.at||0;
const GAPS=[0,1,3];
export function nextDue(e){const last=lastOf(e);return last+(GAPS[Math.min(e.streak.length,GAPS.length-1)]||1)*DAY;}

export function daysAgoText(t,now=Date.now()){
 const a=new Date(t),b=new Date(now);
 const days=Math.round((Date.UTC(b.getFullYear(),b.getMonth(),b.getDate())-Date.UTC(a.getFullYear(),a.getMonth(),a.getDate()))/DAY);
 return days<=0?'today':days===1?'yesterday':`${days} days ago`;
}

// The card's words and button for each state.
export function focusCopy(focus,now=Date.now()){
 if(!focus)return {title:'Pick your first verse',line:'Choose from what you believe, or any verse you like.',action:null};
 const n=phrasesFor(focus.item).length;
 if(focus.status==='due')return {line:`You learned this ${daysAgoText(focus.since,now)}. Can you still say it?`,action:'Review from memory',review:true,hideText:true};
 if(focus.status==='waiting'){const d=Math.max(1,Math.ceil((focus.nextAt-now)/DAY));return {line:`Learned. I’ll check it again in ${d===1?'a day':d+' days'}.`,action:'Practice it again',hideText:true};}
 const known=Math.min(n,focus.phrasesKnown||0);
 if(known>0&&known<n)return {line:known===1?'You know the opening. Let’s put the whole verse together.':`You know ${known} of ${n} phrases. Let’s put the whole verse together.`,action:'Continue memorizing'};
 if(known>=n&&n>0)return {line:'You’ve built every phrase. Now say it whole.',action:'Continue memorizing'};
 return {line:focus.status==='building'?'Let’s start building it from memory.':'A new verse to learn.',action:'Start memorizing'};
}
