import { lessonTitle } from '../../core/classroom/courseGuide.js';
import { useEffect, useRef, useState } from 'react';
import { ROUTES } from '../../app/routes';
import OG1InlineBible from './OG1InlineBible';
import { getInstructionalMove, getStandardProgress, updateLearningExperience } from '../../core/classroom/learningEngine';
import {creditRecitation} from '../../core/practice/lessonLink.js';
import { evaluateTeachingChoice, saveTeachingDecision, continueTeaching, restartTeaching } from '../../core/classroom/teacherLedEngine';
import {navigateScene,sceneRevealCount} from '../../core/classroom/og1SceneFlow';
import { askJeremiahTeacher } from '../../services/jeremiahTeacher';
import { getLessonMedia } from '../../data/curriculum/mediaCatalog';
import { VISUAL_ASSETS } from '../../data/curriculum/visualCatalog';
import {createVisualBrief,chooseLessonVisual} from '../../core/classroom/visualIntelligence';
import useDiscoveredLessonVisual from './useDiscoveredLessonVisual';
import LessonActivity from './LessonActivity';
import ShemaExperience, { ShemaPhrasePractice, ShemaTeachBack } from './ShemaExperience';
import useLessonNarration from './useLessonNarration';
import {OG1_SCENE_NARRATION} from '../../core/classroom/og1NarrationManifest';
import JourneyDestinations, { DestinationArt } from './JourneyDestinations';
import {OG1IdentityInvestigation,OG1ReturnToShema,OG1ConsequenceJourney,OG1FinalSynthesis} from './OG1StoryClimax';
import OG1ExitExam from './OG1ExitExam';
import OG1PilotSurvey from '../pilot/OG1PilotSurvey';
import {recordPilotMilestone} from '../pilot/pilotProgress';
import {rateOG1Lesson} from '../../core/classroom/og1LessonRating';
import {OG1_JOURNEY_CHAPTERS} from './OG1JourneyMap';
import OG1LessonToolbar from './OG1LessonToolbar';
import OG1RestartDialog from './OG1RestartDialog';
import OptionalLessonVideo from './OptionalLessonVideo';
import LessonIcon from '../../shared/lesson/LessonIcon';
import {getOG1LessonLocation} from '../../core/classroom/og1LessonLocation';
import {OG1_EXIT_EXAM_VERSION} from '../../data/curriculum/og1ExitExam';
import './OG1LessonPlayer.css';
import './OG1ThemeConsistency.css';
import './OG1StageOne.css';
import OG1ResponseWorkspace, {OG1TeacherFeedback} from './OG1ResponseWorkspace';
import OG1ChapterGuide from './OG1ChapterGuide';
import OG1OpeningExperience from './OG1OpeningExperience';
import './OG1InteractiveExperience.css';
import './JeremiahLessonTheme.css';
import {lessonSignatureEnabled,signatureEyebrow} from './lessonSignature';
import './OG1LessonSignature.css';
import './OG1LessonSceneInteriors.css';
import './OG1Guided.css';
import {LiveTalkButton} from '../live/LiveTalkSheet.jsx';
import {useOwnerLive} from '../live/ownerLive.js';

// These are instructional purposes, not image IDs or keyword searches.
// Broad worship may use broad imagery; specific evidence must match the
// passage/subject. A missing or broken image is never replaced by Moses.
const APPLICATION_MOMENTS = [
 {intent:'general',topic:'worship',learningGoal:'Undivided worship of the one LORD',label:'UNDIVIDED WORSHIP'},
 {intent:'concept',topic:'wholehearted love',reference:'Deuteronomy 6:5',
  learningGoal:'Loving the LORD with heart, soul and might',label:'WHOLEHEARTED LOVE'},
 {intent:'historical',subject:'Paul',reference:'1 Corinthians 8:4',
  learningGoal:'Paul teaches the early church about the one God',label:'ONE GOSPEL'}
];
function BiblicalApplicationArt({index,content,move}) {
 const placement=APPLICATION_MOMENTS[index];
 const brief=placement?createVisualBrief({content,move,placement}):null;
 const approved=brief?chooseLessonVisual(brief,VISUAL_ASSETS).asset:null;
 const {asset:visual,onError}=useDiscoveredLessonVisual(brief,approved);
 return <div className="ogp-mission-photo">
  {visual?<img key={visual.id} src={visual.src} alt={visual.alt}
    style={{objectPosition:visual.focal||'50% 40%'}} loading="lazy" decoding="async"
    onError={onError}/>:<div className="ogp-mission-graphic" role="img"
    aria-label={placement?.learningGoal||'Scripture teaching'}>
    <strong>{placement?.label}</strong><span>ONE LORD</span>
    <small>{placement?.reference||'SCRIPTURE & LIFE'}</small>
   </div>}
  <span>{placement?.label||'THE LESSON'}</span>


 </div>;
}

// A specific named scene requires matching evidence. A broadly applicable
// command (like Deut. 6:5) may use an everyday, purpose-matched photograph.
// This accepts authored visualPlacement metadata from *any* standard.
function readingVisualPlacement(verse) {
 if(verse.visualPlacement)return verse.visualPlacement;
 const reference=String(verse.reference||'').trim();
 if(/^Deuteronomy 6:5\b/i.test(reference))return {
  intent:'concept',topic:'heart soul might',reference:'Deuteronomy 6:5',
  learningGoal:'Deuteronomy 6:5 calls for wholehearted love for the LORD'};
 if(/^Exodus 20:3(?:-|–|—|$)/i.test(reference))return {
  intent:'concept',topic:'exclusive worship',reference:'Exodus 20:3-5',
  learningGoal:'Exclusive worship means no rival gods or idols'};
 return {intent:'scripture',reference,learningGoal:'Understand '+reference+' in context'};
}
function ScriptureArt({verse,content,move}) {
 const placement=readingVisualPlacement(verse);
 const brief=createVisualBrief({content,move,placement});
 const approved=chooseLessonVisual(brief,VISUAL_ASSETS).asset;
 const {asset:visual,onError}=useDiscoveredLessonVisual(brief,approved);
 if(visual)return <img key={visual.id} className="ogp-verse-photo" src={visual.src}
  alt={visual.alt} loading="lazy" decoding="async"
  style={{objectPosition:visual.focal||'50% 45%'}} onError={onError}/>;
 // Unsupported or temporarily unavailable imagery gets designed Scripture
 // typography, never a misleading image of the wrong biblical figure.
 const parts=String(verse.reference||'').split(/\s+(?=\d)/);
 return <div className="ogp-verse-graphic" role="img"
  aria-label={'Scripture graphic for '+verse.reference}>
  <span>THE WORD</span><strong>{parts.slice(-1)[0]||'SCRIPTURE'}</strong>
  <small>{parts.slice(0,-1).join(' ')||verse.reference}</small><i aria-hidden="true">✦</i>
 </div>;
}

// Reading notes are shown only when real commentary exists.
function readingCommentary(note='') {
 const cleaned=String(note).replace(/^KJV(?:\s+excerpt(?:\s+from\s+verse\s+\d+)?)?\.\s*/i,'').trim();
 return cleaned || null;
}

const CHAPTER_NAMES=OG1_JOURNEY_CHAPTERS.map(chapter=>chapter.title);
const CHAPTER_SLUGS=OG1_JOURNEY_CHAPTERS.map(chapter=>chapter.id);
const SCENE_DESCRIPTIONS = {
 roadmap:'YOUR PATH', 'shema-encounter':'THE INVITATION','shema-manuscript':'THE MANUSCRIPT','shema-cinema':'THE FILM','shema-connection':'THE NEXT VERSE','shema-resolution':'THE CONNECTION',read:'THE TEXT', intro:'THE QUESTION', discovery:'INTERACTIVE STUDY', witness:'THE EVIDENCE',
 timeline:'THE THREAD', identity:'THE DOCTRINAL QUESTION', comparison:'THE DISTINCT EXPLANATIONS', return:'THE CONFESSION AND RESPONSE', mission:'THE CONSEQUENCES',
 insight:'THE INSIGHT', watch:'THE FILM', videoCheck:'LOOK CLOSER', task:'YOUR TURN'
};
const VERBS = { learn:'BEGIN', 'shema-show':'READ', 'isaiah-show':'EXAMINE', 'continuity-show':'CONNECT','distinction-show':'COMPARE','devotion-show':'APPLY' };
const TITLES = {learn:'One confession. One story.', 'shema-show':'Hear, O Israel.', 'isaiah-show':'No God before, beside, or after.', 'continuity-show':'Jesus repeats the confession.', 'distinction-show':'What is the actual disagreement?', 'devotion-show':'The confession shapes your life.'};

const DISCOVERIES={
 'learn':{question:'Where will this confession lead?',options:[['Moses','Moses calls Israel to hear that the LORD our God is one LORD.'],['Isaiah','Isaiah declares there is no God before, beside, or after the LORD.'],['Jesus','Jesus repeats the Shema as the first commandment in Mark 12:29.'],['Paul','Paul teaches the church that there is none other God but one.']],closer:'From Moses to Isaiah, Jesus, and Paul, the confession remains one.'},
 'shema-show':{question:'Touch a phrase to discover its role.',options:[['HEAR','Shema is a call to listen and respond.'],['OUR GOD','The LORD is the God to whom Israel belongs.'],['ONE LORD','The confession identifies the one LORD, leading into wholehearted love.']],closer:'These are not disconnected vocabulary words. Together, they form a confession and a response.'},
 'isaiah-show':{question:'Could another god exist in any direction?',options:[['BEFORE','Isaiah 43:10: no God was formed before him.'],['BESIDE','Isaiah 44:6: no God exists beside him.'],['AFTER','Isaiah 43:10: none shall be after him.']],closer:'Isaiah excludes rivals across time and alongside the LORD.'},
 'continuity-show':{question:'Follow the confession through Scripture.',options:[['MOSES','Deuteronomy 6:4: the LORD our God is one LORD.'],['JESUS','Mark 12:29: Jesus begins with the same confession.'],['PAUL','1 Corinthians 8:4: there is none other God but one.']],closer:'The witness advances in history without replacing the confession.'},
 'distinction-show':{question:'Touch each position to see where the disagreement really is.',options:[['SHARED','Both Oneness and trinitarian theology confess one God.'],['TRINITARIAN','One divine essence in three coequal, coeternal persons.'],['ONENESS','The one God is revealed as Father, in the incarnate Son, and as Holy Spirit; no eternal plurality of divine persons.']],closer:'A fair explanation starts with what is shared, then identifies the precise difference.'},
 'devotion-show':{question:'What response follows the confession?',options:[['WORSHIP','The LORD alone receives worship; no rival god shares devotion.'],['LOVE','Deuteronomy 6:5 commands love with all heart, soul and might.'],['WITNESS','The one Lord is proclaimed in one gospel to all people.']],closer:'This chapter applies OG.1.5: exclusive devotion, covenantal faithfulness and the witness of the one gospel.'}
};

function createMoments(move,video) {
 if(move.type==='complete')return [];
 if(move.type!=='teach')return [{kind:'task',verb:move.assessmentRole==='memory_recall'?'RECALL':move.type==='free_response'?'EXPLAIN':move.interaction?.type==='match'?'CONNECT':'ANSWER',title:move.title}];
 // The opening owns one guided, ungraded witness preview, not four screens.
 if(move.id==='learn')return [{kind:'read',verb:'BEGIN',title:'One confession. One story.',verse:move.scripture?.[0]}];
 if(move.id==='shema-show')return [
  {kind:'shema-encounter',verb:'ENCOUNTER',title:'Before you explain it, hear it.'},
  {kind:'shema-manuscript',verb:'EXPLORE',title:'Three phrases. One confession.'},
  ...(video?[{kind:'shema-cinema',verb:'WATCH',title:'Listen to the Shema',video}]:[]),
  {kind:'shema-connection',verb:'DISCOVER',title:'One LORD. Now what?'},
  {kind:'shema-echad',verb:'UNDERSTAND',title:'What does echad mean?'}
 ];
 const moments=[];
 if(move.scripture?.length)moments.push({kind:'read',verb:VERBS[move.id]||'READ',title:TITLES[move.id]||move.title,verse:move.scripture[0]});
 else moments.push({kind:'intro',verb:'ENCOUNTER',title:TITLES[move.id]||move.title});
 // Exactly one roadmap moment follows the initial Scripture encounter.
 // The journey is shown in compact progress notices, not a separate slide.
 const discovery=DISCOVERIES[move.id];
 if(move.id==='isaiah-show')moments.push({kind:'witness',verb:'EXAMINE THE EVIDENCE',title:'Three declarations. One conclusion.'});
 else if(move.id==='continuity-show')moments.push({kind:'timeline',verb:'FOLLOW THE THREAD',title:'Does the confession change?'});
 else if(move.id==='distinction-show')moments.push({kind:'identity',verb:'EXAMINE THE QUESTIONS',title:'Three texts. Two explanations.'},{kind:'comparison',verb:'COMPARE THE CLAIMS',title:'Where the interpretations differ.'});
 else if(move.id==='devotion-show'){moments.unshift({kind:'return',verb:'RETURN TO THE BEGINNING',title:'Deuteronomy 6:4 leads to verse 5.'});moments.push({kind:'mission',verb:'FOLLOW THE CONSEQUENCES',title:'One Lord. An undivided response.'});}
 else if(discovery)moments.push({kind:'discovery',verb:'INVESTIGATE',title:discovery.question,discovery});
 // Visual Scripture scenes teach the content without redundant text-only slides.
 if(move.id==='distinction-show')moments.push({kind:'doctrine-summary',verb:'THE CONCLUSION',title:'What the difference actually means.'});
 if(move.id==='shema-show'&&video) {
  const film={kind:'watch',verb:'WATCH',title:'Listen to the meaning of Shema',video};
  const response=video.lessonCheck?{kind:'videoCheck',verb:'NOTICE',title:'What did you notice?',check:video.lessonCheck}:null;
  // Place the film before explanation so students discover before Jeremiah interprets.
  const read=moments.filter(m=>m.kind==='read');
  const other=moments.filter(m=>m.kind!=='read');
  return [...read,film,...(response?[response]:[]),...other];
 }
 return moments;
}

export default function OG1LessonPlayer({content,state,onStateChange,onNavigate,standalone=false}) {
 const ownerLive=useOwnerLive({enabled:standalone});
 const move=getInstructionalMove(content,state.currentMoveId);
 const video=getLessonMedia(content).find(item=>item.id==='jeremiah-shema-film');
 const moments=createMoments(move,video);
 const [moment,setMoment]=useState(0);
 const [draft,setDraft]=useState({});
 const [mediaChoice,setMediaChoice]=useState('');
 const [evidenceIndex,setEvidenceIndex]=useState(0);
 const guidedNavigationRef=useRef(false);
 const [practiceStep,setPracticeStep]=useState(0);
 const [thinking,setThinking]=useState(false);
 const [error,setError]=useState('');
 const [confirmRestart,setConfirmRestart]=useState(false);
 const [inlineBibleReference,setInlineBibleReference]=useState(null);
 const [completionScreen,setCompletionScreen]=useState('exam');
 const [chapterMapOpen,setChapterMapOpen]=useState(false);
 const [revealed,setRevealed]=useState({});
 // Presentation-only preview gate (lessonSignature.js); read once per mount.
 const [signature]=useState(()=>lessonSignatureEnabled());
 const abort=useRef(null);
 const stageRef=useRef(null);
 const priorMove=useRef(move.id);
 const finish=move.type==='complete';
 const assessment=move.type!=='teach'&&!finish;
 const written=['free_response','mastery_response'].includes(move.type);
 const matching=move.interaction?.type==='match';
 const reasoning=move.interaction?.type==='reasoning';
 const feedback=state.experience?.teachingDecision?.moveId===move.id?state.experience.teachingDecision.decision:null;
 const savedDraft=state.experience?.drafts?.[move.id]||{};
 const form={...savedDraft,...draft};
 const ready=written?Boolean(form.responseText?.trim()):matching?move.interaction.items.every(i=>form.placements?.[i.id]):reasoning?Boolean(form.claimId&&form.reasonId):Boolean(form.selectedChoiceId);
 const total=moments.length;
 const current=moments[Math.min(moment,total-1)];
 const hasMoreReveals=evidenceIndex+1<sceneRevealCount(current);
 const percent=getStandardProgress(content,state);
 const examSubmitted=Boolean(state.experience?.exitExam?.version===OG1_EXIT_EXAM_VERSION && state.experience?.exitExam?.latest);
 const finalRating=finish?rateOG1Lesson(content,state):null;
 const displayProgress=finish?100:percent;
 const location=getOG1LessonLocation(content,move,completionScreen,examSubmitted,standalone);
 const chapterNumber=location.chapterNumber;
 // Only track anonymous chapter visits and completion in the standalone pilot.
 // Local learning responses and exam scores never leave the browser through this endpoint.
 useEffect(()=>{
  if(!standalone)return;
  recordPilotMilestone('started',0);
  if(chapterNumber>=1&&chapterNumber<=5)recordPilotMilestone('chapter',chapterNumber);
  if(finish&&examSubmitted)recordPilotMilestone('completed',5);
  else if(finish)recordPilotMilestone('assessment',5);
 },[standalone,chapterNumber,finish,examSubmitted]);

 const chapter=finish?'complete':CHAPTER_SLUGS[chapterNumber-1]||'opening';
 const sceneClass=current?.kind||'complete';
 const writingWorkspace=written;
 const revealKey=move.id+':'+moment;
 const revealLimit=Math.max(evidenceIndex,revealed[revealKey]||0);
 // Spoken moments are editorial choices, not narration of every button and quiz.
 // Reveals inside the Shema scene are voiced only when the student chooses them.
 const narrationText =
  move.id==='learn'&&current?.kind==='read'
   ? OG1_SCENE_NARRATION.witnessCards[evidenceIndex]
  : current?.kind==='shema-encounter'
   ? OG1_SCENE_NARRATION.opening
  : current?.kind==='witness'
   ? OG1_SCENE_NARRATION.isaiahWitness[evidenceIndex]
  : current?.kind==='timeline'
   ? OG1_SCENE_NARRATION.continuity[evidenceIndex]
  : current?.kind==='discovery'&&move.id==='learn'
   ? OG1_SCENE_NARRATION.witnessCards[evidenceIndex]
  : current?.kind==='identity'&&evidenceIndex===0
   ? OG1_SCENE_NARRATION.identity
  : current?.kind==='comparison'&&evidenceIndex===0
   ? OG1_SCENE_NARRATION.comparison
  : current?.kind==='mission'&&evidenceIndex===0
   ? OG1_SCENE_NARRATION.mission
  : current?.kind==='return'
   ? OG1_SCENE_NARRATION.return
  : current?.kind==='read'&&move.id==='learn'&&current?.verse?.text
   ? current.verse.text
  : null;
 const narration=useLessonNarration({text:narrationText,key:move.id+':'+moment+':'+evidenceIndex});
 useEffect(()=>{if(priorMove.current!==move.id){priorMove.current=move.id;setMoment(0);setDraft({});setMediaChoice('');setEvidenceIndex(0);setPracticeStep(0);setError('');setInlineBibleReference(null);}},[move.id]);
 useEffect(()=>()=>abort.current?.abort(),[]);
 useEffect(()=>{stageRef.current?.focus({preventScroll:true});window.scrollTo({top:0,behavior:'auto'});},[move.id,moment]);
 // A primary-action reveal starts at its beginning; optional keyboard review
 // retains control focus, just as it does on the approved phrase card.
 useEffect(()=>{if(!guidedNavigationRef.current)return;guidedNavigationRef.current=false;stageRef.current?.focus({preventScroll:true});window.scrollTo({top:0,behavior:'auto'});},[evidenceIndex]);
 function change(patch) {
  if(thinking||feedback)return;
  setDraft(old=>({...old,...patch}));
  onStateChange(old=>updateLearningExperience(old,{drafts:{[move.id]:{...(old.experience?.drafts?.[move.id]||{}),...patch}}}));
 }
 function readVerse(reference) {
  narration.stop();
  setInlineBibleReference(reference);
 }
 function advance(){
  if(current?.kind==='videoCheck'&&!mediaChoice){setError('Choose an answer before continuing. It does not need to be correct.');return;}
  const next=navigateScene(moments,moment,evidenceIndex,'next');
  if(next.atEnd){if(move.type==='teach')onStateChange(old=>continueTeaching(old,content));return;}
  guidedNavigationRef.current=next.moment===moment&&['shema-echad','identity'].includes(current?.kind);
  setError('');setRevealed(old=>({...old,[move.id+':'+next.moment]:Math.max(old[move.id+':'+next.moment]||0,next.reveal)}));setMoment(next.moment);setEvidenceIndex(next.reveal);
  if(next.moment!==moment)setMediaChoice('');
 }
 function inspectReveal(index){
  if(index<0||index>revealLimit)return;
  setEvidenceIndex(index);
 }
 function back(){
  const previous=navigateScene(moments,moment,evidenceIndex,'back');
  guidedNavigationRef.current=previous.moment===moment&&['shema-echad','identity'].includes(current?.kind);
  setError('');setMoment(previous.moment);setEvidenceIndex(previous.reveal);
 }
 function restart(){narration.stop();abort.current?.abort();setThinking(false);setError('');setMoment(0);setDraft({});setMediaChoice('');setEvidenceIndex(0);setPracticeStep(0);setConfirmRestart(false);setCompletionScreen('exam');setRevealed({});setChapterMapOpen(false);onStateChange(old=>restartTeaching(content,old));}
 async function check(){
  if(thinking||feedback)return;
  const anyAnswer=ready;
  if(!anyAnswer){setError('Please answer this question before continuing. Your answer does not have to be correct.');return;}
  const answer=written?{text:form.responseText.trim()}:matching?{placements:form.placements}:reasoning?{claimId:form.claimId,reasonId:form.reasonId}:{choiceIds:[form.selectedChoiceId]};
  let decision=evaluateTeachingChoice(move,answer);
  if(!decision){
   setThinking(true);const controller=new AbortController();abort.current=controller;
   try{decision=await askJeremiahTeacher({standardId:content.standardId,moveId:move.id,learnerResponse:answer,learnerState:{completedMoveIds:state.completedMoveIds,evidenceIds:state.evidenceIds,misconceptions:state.misconceptions,attemptsByMove:state.attemptsByMove}},controller.signal);}
   catch(e){if(e.name!=='AbortError')decision={verdict:'unscored',strategy:'continue_without_grade',source:'service-unavailable',teacherMessage:'Your answer was saved. Jeremiah could not assess it right now, so this response will not count toward your score. You can continue learning.',evidenceObserved:[],misconceptionIds:[]};}
   finally{if(!controller.signal.aborted)setThinking(false);}
   if(controller.signal.aborted)return;
   if(!decision)decision={verdict:'unscored',strategy:'continue_without_grade',source:'service-unavailable',teacherMessage:'Your answer was saved. Jeremiah could not assess it right now, so this response will not count toward your score. You can continue learning.',evidenceObserved:[],misconceptionIds:[]};
  }
  if(!standalone)creditRecitation(window.localStorage,move,decision,{helped:Boolean(form.usedSupport)});
  onStateChange(old=>saveTeachingDecision(old,content,move,decision));
 }
 const writingAction=feedback?<button type="button" className="ogp-action" onClick={()=>onStateChange(old=>continueTeaching(old,content))}>Continue →</button>:<button type="button" className="ogp-action" onClick={check} disabled={thinking}>{thinking?'Checking…':move.assessmentRole==='memory_recall'?'Check my recitation':'Discuss my explanation'} →</button>;
 const writingProps={move,value:form.responseText||'',disabled:Boolean(feedback)||thinking,onChange:value=>change({responseText:value}),feedback,onReadBible:readVerse,actions:writingAction,usedSupport:Boolean(form.usedSupport),onUseSupport:()=>change({usedSupport:true})};
 const buttonText=current?.kind==='roadmap'?'Meet the four witnesses':current?.kind==='insight'?(move.id==='distinction-show'?'Finish the doctrinal investigation':move.id==='devotion-show'?'Bring the whole lesson together':'Carry this understanding forward'):current?.kind==='watch'?'Reflect on what you saw':current?.kind==='videoCheck'?'Continue to the activity':moment===total-1?'Continue to the next activity':current?.kind==='read'&&move.id==='learn'?'Meet the witnesses':current?.kind==='read'?'Investigate this passage':current?.kind==='teach'?'Uncover the next connection':'Continue the journey';
 const guided=signature&&!standalone;
 const audioNotice=narration.error&&<div className="ogp-voice-error" role="status"><span>{narration.error} You can continue reading.</span>{narration.unavailable&&narrationText&&<p className="ogp-voice-caption"><span className="ogp-visually-hidden">Jeremiah says: </span>{narrationText}</p>}</div>;
 const liveEntry=(!standalone||ownerLive)&&completionScreen!=='survey'&&<div className="ogp-live-entry"><LiveTalkButton surface={{kind:'lesson',lessonId:content.standardId,step:written||(finish&&completionScreen==='exam')?'assessment':'teach'}} context={(written||(finish&&completionScreen==='exam'))?`${content.standardTitle||'This lesson'} · assessment in progress: Jeremiah will wait until you finish`:`About this lesson: ${content.standardTitle||'this lesson'}`} label={guided?'Talk with Jeremiah':'Talk with Jeremiah about this lesson'} onOpen={()=>narration.stop()}/></div>;
 const compactHeader=guided?<div className="guide-heading">
   <div>
    <span>{finish?'Lesson 1':chapterNumber?'Chapter '+chapterNumber+' of '+CHAPTER_NAMES.length:'The One True God · Lesson 1'}</span>
    <h1>{finish?location.title:chapterNumber?CHAPTER_NAMES[chapterNumber-1]:lessonTitle(content)}</h1>
   </div>
   <button type="button" aria-haspopup="dialog" aria-expanded={chapterMapOpen} onClick={()=>setChapterMapOpen(true)}><LessonIcon name="context"/>Chapters</button>
 </div>:<>
   <div className="ogp-compact-header">
    <div className="ogp-compact-heading">
     {signature&&<span className="ogp-compact-eyebrow" aria-hidden="true">{signatureEyebrow({finish,chapterNumber,total:CHAPTER_NAMES.length})}</span>}
     <h1>{finish?location.title:chapterNumber===0?(signature&&location.title.includes(' · ')?<><span className="ogp-visually-hidden">{location.title.split(' · ')[0]+' · '}</span>{location.title.split(' · ').slice(1).join(' · ')}</>:location.title):signature?<><span className="ogp-visually-hidden">{`Chapter ${chapterNumber} · `}</span>{CHAPTER_NAMES[chapterNumber-1]}</>:`Chapter ${chapterNumber} · ${CHAPTER_NAMES[chapterNumber-1]}`}</h1>
    </div>
    <nav className="ogp-mini-timeline" aria-label="Five lesson chapters">
     <div className="ogp-mini-caption"><span>{finish?'CHAPTERS COVERED':'YOUR JOURNEY'}</span><strong>Up next: {location.next}</strong></div>
     <button className="og2-map-toggle" type="button" aria-expanded={chapterMapOpen} aria-controls="og2-chapter-guide" onClick={()=>setChapterMapOpen(open=>!open)}><LessonIcon name="context"/>{chapterMapOpen?'Close map':'View chapter map'}</button>
     <ol>{CHAPTER_NAMES.map((name,i)=><li key={name} className={finish||chapterNumber>i+1?'is-complete':chapterNumber===i+1?'is-current':'is-ahead'} aria-current={!finish&&chapterNumber===i+1?'step':undefined} title={`Chapter ${i+1}: ${name}`}>
      <span className="ogp-mini-node" aria-hidden="true">{finish||chapterNumber>i+1?'✓':i+1}</span>
      <span className="ogp-visually-hidden">{name}{finish||chapterNumber>i+1?' — covered':chapterNumber===i+1?' — current':' — ahead'}</span>
     </li>)}</ol>
    </nav>
   </div>
 </>;
 return <div className={`ogp-page ogp-stage1 ogp-stage2${guided?' og-guided':''}${signature?' ogp-signature':''} ogp-theme-${chapter} ogp-scene-${sceneClass}`}>
  {signature?<div className="ogs-hero">
   <OG1LessonToolbar guided={guided} standalone={standalone} narration={narration} narrationText={narrationText} onNavigate={onNavigate} onRestart={()=>setConfirmRestart(true)} chapters={content.lessonChapters} chapterNumber={chapterNumber} finish={finish} onOpenMap={()=>setChapterMapOpen(true)}/>
   <div className="ogs-hero-body">{compactHeader}</div>
   {/* Truthful teaching coverage (same value and semantics as before), shown in the signature flame. */}
   <div className="ogs-coverage"><span className="ogs-coverage-label" aria-hidden="true">{finish?'Teaching covered':'Teaching coverage'} · {displayProgress}%</span><div className="ogp-progress" role="progressbar" aria-label="OG.1 teaching coverage" aria-valuemin={0} aria-valuemax={100} aria-valuenow={displayProgress}><span style={{width:displayProgress+'%'}}/></div></div>
  </div>:<>
  <OG1LessonToolbar standalone={standalone} narration={narration} narrationText={narrationText} onNavigate={onNavigate} onRestart={()=>setConfirmRestart(true)} chapters={content.lessonChapters} chapterNumber={chapterNumber} finish={finish} onOpenMap={()=>setChapterMapOpen(true)}/>
  <div className="ogp-progress" role="progressbar" aria-label="OG.1 teaching coverage" aria-valuemin={0} aria-valuemax={100} aria-valuenow={displayProgress}><span style={{width:displayProgress+'%'}}/></div>
  </>}
  {!guided&&audioNotice}
  {/* Live Jeremiah in Lessons (#81 7412625248). The surface carries this lesson; graded responses and the exit exam are the
      lesson's assessment, where the server holds all teaching (assessment rules). Preview builds only. */}
  {!guided&&liveEntry}
  {confirmRestart && <OG1RestartDialog onCancel={()=>setConfirmRestart(false)} onRestart={restart}/>}
  <main className="ogp-shell" key={move.id}>
   {!signature&&compactHeader}
   <OG1ChapterGuide guided={guided} onBegin={move.id==='learn'?()=>{setChapterMapOpen(false);advance()}:null} expanded={chapterMapOpen} onClose={()=>setChapterMapOpen(false)} chapterNumber={chapterNumber} finish={finish} taskTitle={finish?location.title:move.title} next={location.next}/>
   {finish?(completionScreen==='survey'?<OG1PilotSurvey completed standalone={standalone} onDone={()=>onNavigate(standalone||window.sessionStorage.getItem('jeremiah-pilot-active')==='1'?ROUTES.PILOT:ROUTES.CLASSROOM_STUDY)}/>:completionScreen==='understanding'?<section className="ogp-finish ogp-finish--understanding" aria-labelledby="ogp-understanding-title">
 <div className="ogp-depth-report"><span className="ogp-understanding-eyebrow">YOUR LEARNING · OG.1</span><h1 id="ogp-understanding-title">Your Understanding</h1><p className="ogp-understanding-level">{finalRating.displayLabel}</p><p>Weighted performance: {finalRating.score===null?'Not assessed':finalRating.score+'%'} · Evidence coverage: {finalRating.coverage}%</p><p>{finalRating.levelDetermined?finalRating.meaning:finalRating.pendingMessage}</p><p>{finalRating.note}</p><div className="ogp-depth-report-list">{finalRating.standards.map(item=><div key={item.standardId}><strong>{item.standardId}</strong><span>{item.displayLabel}</span><small>Weighted performance: {item.score===null?'Not assessed':item.score+'%'} · Evidence coverage: {item.coverage}%</small>{item.recitationVerified!==null&&<small>Deuteronomy 6:4 KJV recitation: {item.recitationVerified?'Verified in the recall check':item.recitationAttempted?'Attempted; not yet verified':'Not yet attempted'}</small>}<p>{item.levelDetermined?item.meaning:item.pendingMessage}</p><small><strong>What you demonstrated:</strong> {item.evidence}</small><small><strong>What to work on next:</strong> {item.nextStep}</small></div>)}</div></div>
 <div className="ogp-finish-actions"><button type="button" className="ogp-action" onClick={()=>{setCompletionScreen('summary');window.scrollTo({top:0,behavior:'auto'})}}>Continue to final summary →</button><button type="button" className="ogp-back" onClick={()=>setCompletionScreen('exam')}>Review assessment <LessonIcon name="context"/></button></div>
 </section>:completionScreen==='summary'?<section className="ogp-finish ogp-finish--synthesis" aria-label="Final lesson summary"><button type="button" className="ogp-floating-feedback" onClick={()=>{setCompletionScreen('survey');window.scrollTo({top:0,behavior:'auto'})}}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M20 15a3 3 0 0 1-3 3H9l-5 3V6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3z"/><path d="M8 8h8M8 12h5"/></svg>Feedback · optional <span aria-hidden="true">→</span></button><OG1FinalSynthesis onOpenBible={readVerse}/><div className="ogp-finish-survey-invite" role="region" aria-labelledby="ogp-feedback-notice-title"><div className="ogp-feedback-notice-label"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4h.01"/></svg><span>BEFORE YOU GO · YOUR FEEDBACK MATTERS</span></div><h2 id="ogp-feedback-notice-title">Help shape the next Jeremiah lesson.</h2><p>Rate the teaching, imagery, interface, narrator, pacing, and more. Tell us exactly what to keep—and what needs to change. The survey is optional, anonymous, and separate from your answers.</p><div className="ogp-finish-actions"><button type="button" className="ogp-action" onClick={()=>{setCompletionScreen('survey');window.scrollTo({top:0,behavior:'auto'})}}>{standalone?'Take the survey':'Evaluate the experience'} →</button><button type="button" className="ogp-back" onClick={()=>onNavigate(standalone||window.sessionStorage.getItem('jeremiah-pilot-active')==='1'?ROUTES.PILOT:ROUTES.CLASSROOM_STUDY)}>Finish without survey</button><button type="button" className="ogp-back" onClick={()=>{setCompletionScreen('understanding');window.scrollTo({top:0,behavior:'auto'})}}>← Understanding report</button></div></div></section>:<OG1ExitExam state={state} onStateChange={onStateChange} onReadBible={readVerse} onContinue={()=>{setCompletionScreen('understanding');window.scrollTo({top:0,behavior:'auto'})}}/>):<>
    <section key={move.id+':'+moment} ref={stageRef} tabIndex={-1} className={`ogp-stage ogp-stage--${sceneClass}`} aria-label={current.verb+' learning moment'} data-workspace={writingWorkspace||undefined}>
     {!writingWorkspace&&(move.id!=='learn'||current.kind!=='read')&&!['identity','return','mission','roadmap','doctrine-summary'].includes(current.kind)&&!current.kind?.startsWith('shema-')&&<><span className="ogp-verb"><span className="ogp-verb-dash"/> {current.verb}</span><h1>{current.title}</h1></>}
     {current.kind==='roadmap'&&null}
     {current.kind?.startsWith('shema-')&&<ShemaExperience content={content} move={move} kind={current.kind} sequenceIndex={evidenceIndex} revealedThrough={revealLimit} onInspect={inspectReveal} video={current.video} onVideoPlay={narration.stop} onOpenBible={readVerse} onSpeak={narration.speak}/>}
     {current.kind==='read'&&move.id==='learn'&&<OG1OpeningExperience guided={guided} onOverview={()=>setChapterMapOpen(true)} content={content} move={move} onOpenBible={readVerse} onContinue={advance} onWitnessChange={setEvidenceIndex}/>}
     {current.kind==='read'&&move.id!=='learn'&&<div className="ogp-scripture-scene">
      <div className="ogp-scripture-ornament" aria-hidden="true"><ScriptureArt content={content} move={move} verse={current.verse}/></div>
      <div className="ogp-scripture-content">
       <span className="ogp-scripture-index">{current.verse.reference.toUpperCase()} · KJV</span>
       <blockquote className="ogp-verse">“{current.verse.text}”</blockquote>
       {readingCommentary(current.verse.note)&&<p className="ogp-scripture-commentary">{readingCommentary(current.verse.note)}</p>}
       <div className="ogp-scripture-footer"><button type="button" className="ogp-link" onClick={()=>readVerse(current.verse.reference)}>Read in context <LessonIcon name="context"/></button></div>
      </div>
     </div>}
     {current.kind==='intro'&&<p className="ogp-thought">Let's follow the confession from Moses through the prophets and into the apostolic witness.</p>}
     
     {current.kind==='witness'&&<div className="ogp-witness">
      <p className="ogp-prompt">Isaiah makes three connected claims. Reveal each one and see how the evidence fits together.</p>
      <div className="ogp-witness-timeline" role="group" aria-label="Isaiah's three declarations">
       {['BEFORE','BESIDE','AFTER'].map((label,i)=><button type="button" key={label} className={evidenceIndex===i?'active':''} aria-pressed={evidenceIndex===i} disabled={i>revealLimit} onClick={()=>inspectReveal(i)}>
        <span className="ogp-witness-number">0{i+1}</span><strong>{label}</strong>
        <small>{i===evidenceIndex?'Now exploring':i<=revealLimit?'Review':'Next'}</small>
       </button>)}
      </div>
      <div className="og2-evidence-board">
       <div className="og2-evidence-art" aria-hidden="true"><DestinationArt tone="isaiah-manuscript"
          content={content} move={move} placement={{intent:'artifact',reference:evidenceIndex===1?'Isaiah 44:6':'Isaiah 43:10',
           learningGoal:'Inspect the later ancient manuscript witness to Isaiah’s declarations'}}/></div>
       <ol aria-label="The evidence collected so far" aria-live="polite">
        {['BEFORE','BESIDE','AFTER'].slice(0,revealLimit+1).map((label,index)=><li key={label} data-active={index===evidenceIndex}>
         <span>ISAIAH'S TESTIMONY · {String(index+1).padStart(2,'0')} / 03 · {label}</span>
         <blockquote>{['“before me there was no God formed”','“beside me there is no God”','“neither shall there be after me”'][index]}</blockquote>
         <strong>{index===1?'ISAIAH 44:6':'ISAIAH 43:10'} · KJV</strong>
         <p>{['No earlier god produced the LORD.','No rival god stands alongside the LORD.','No later god can replace the LORD.'][index]}</p>
        </li>)}
       </ol>
      </div>
      {evidenceIndex===2&&<div className="ogp-evidence-close"><strong>THREE DIRECTIONS. ONE TESTIMONY.</strong><p>Isaiah excludes a god before, beside, or after the LORD. He then calls “all the ends of the earth” to look to the one God for salvation.</p><button type="button" onClick={()=>readVerse('Isaiah 45:22')}>Read Isaiah 45:22 <LessonIcon name="context"/></button></div>}
     </div>}
     {current.kind==='timeline'&&<div className="ogp-trail">
      <p className="ogp-prompt">Trace the confession from Moses to Jesus to Paul. Each witness adds to the story.</p>
      <div className="ogp-trail-track" role="group" aria-label="Scripture witnesses">{[['MOSES','Deuteronomy 6:4','moses'],['JESUS','Mark 12:29','jesus'],['PAUL','1 Corinthians 8:4','apostles']].map(([name,ref,tone],i)=><button type="button" key={name} aria-pressed={evidenceIndex===i} onClick={()=>inspectReveal(i)} disabled={i>revealLimit}>
       <span className="ogp-trail-thumb"><DestinationArt tone={tone} content={content} move={move}/><span className="ogp-trail-order">0{i+1}</span></span>
       <strong>{name}</strong><small>{ref}</small>
      </button>)}</div>
      {evidenceIndex>0&&<ol className="og2-retained-trail" aria-label="The confession carried forward">
       {['MOSES','JESUS','PAUL'].slice(0,evidenceIndex).map((name,index)=><li key={name}><span>{name} · {['Deuteronomy 6:4','Mark 12:29','1 Corinthians 8:4'][index]}</span><blockquote>{['“The LORD our God is one LORD”','“The Lord our God is one Lord”','“there is none other God but one”'][index]}</blockquote><p>{['Moses gives Israel the confession.','Jesus repeats the confession when asked about the first commandment.','Paul applies the confession while confronting idols.'][index]}</p></li>)}
      </ol>}
      <div className="ogp-trail-quote" key={evidenceIndex} aria-live="polite"><div className="ogp-trail-scene" aria-hidden="true"><DestinationArt tone={evidenceIndex===0?'moses-trail':evidenceIndex===1?'jesus-trail':'apostles-trail'} content={content} move={move}/></div><span>{['THE FOUNDATION','THE REAFFIRMATION','THE APOSTOLIC APPLICATION'][evidenceIndex]}</span><blockquote>{['“The LORD our God is one LORD”','“The Lord our God is one Lord”','“there is none other God but one”'][evidenceIndex]}</blockquote><p>{['Moses gives Israel the confession.','Jesus repeats the confession when asked about the first commandment.','Paul applies the confession while confronting idols.'][evidenceIndex]}</p></div>
      {evidenceIndex===2&&<div className="ogp-evidence-close"><strong>PAUL'S ARGUMENT HAS A CONTEXT.</strong><p>In 1 Corinthians 8:4–6, Paul contrasts so-called gods with one God and one Lord Jesus Christ. The Apostolic reading understands this in continuity with the Shema, not as a second deity.</p><div className="ogp-evidence-links">
       <button type="button" onClick={()=>readVerse('1 Corinthians 8:4-6')}>Read 1 Corinthians 8:4–6 <LessonIcon name="context"/></button>
       <button type="button" onClick={()=>readVerse('1 Timothy 2:5')}>One God · One mediator <LessonIcon name="context"/></button>
       <button type="button" onClick={()=>readVerse('James 2:19')}>Belief and response <LessonIcon name="context"/></button>
      </div></div>}
     </div>}
     {current.kind==='identity'&&<OG1IdentityInvestigation sequenceIndex={evidenceIndex} revealedThrough={revealLimit} onInspect={inspectReveal} onOpenBible={readVerse}/>}
     {current.kind==='return'&&<OG1ReturnToShema onOpenBible={readVerse}/>}
     {current.kind==='comparison'&&<div className="ogp-compare">
      <p className="ogp-prompt">Return to the question raised by “one LORD.” We have now read the Word, baptism and prayer passages: how do these two interpretations account for them?</p>
      <div className="ogp-compare-ring"><span>ONE GOD</span><small>Shared confession · Jesus is fully divine and truly human</small></div>
      {evidenceIndex>0&&<div className="ogp-compare-columns" aria-live="polite">
       {evidenceIndex>=1&&<section className="is-revealed"><span>TRINITARIAN TEACHING</span><h2>Three eternal persons</h2><p>One divine essence in three distinct, coequal, coeternal persons: Father, Son and Holy Spirit. Each is fully divine; they are not three gods or parts of God.</p><p><strong>Essence</strong> means the one divine being; <strong>person</strong> names eternal distinctions. <strong>Proceeding</strong> describes the Spirit’s eternal relation of origin, not a later creation.</p></section>}
       {evidenceIndex>=2&&<section className="is-revealed"><span>APOSTOLIC ONENESS</span><h2>One undivided God</h2><p>One indivisible God, without three eternal divine persons. The Son is God’s genuine incarnation: fully divine and truly human. Jesus’ prayers are real human prayer to the Father; God is not confined to his human body.</p></section>}
      </div>}
      {evidenceIndex===2&&<p className="ogp-compare-conclusion">The difference is not whether God is one. The difference concerns eternal personal distinctions and the understanding of Jesus Christ.</p>}
     </div>}
     {current.kind==='doctrine-summary'&&<section className="ogp-doctrine-summary">
      <header><span>SCRIPTURE AND THE CLAIMS WE MAKE</span><h2>What is shared. <em>Where we differ.</em></h2><p>We asked whether “one” could settle who God is. The whole witness of Scripture answers.</p></header>
      <div className="ogp-doctrine-summary-grid">
       <article><span>SHARED</span><h3>One God</h3><p>Neither view teaches three separate gods. The difference is whether there are eternal persons in God.</p></article>
       <article><span>TRINITARIAN</span><h3>Three eternal persons</h3><p>One divine essence, with Father, Son, and Holy Spirit understood as eternally distinct persons.</p></article>
       <article><span>APOSTOLIC ONENESS</span><h3>One undivided God</h3><p>The Father, the Holy Spirit, and the Son as God's genuine incarnation are understood without three eternal divine persons. Jesus is truly human as well as fully divine.</p></article>
      </div>
      <div className="og1-inquiry-payoff"><strong>THE QUESTION ANSWERED · THE APOSTOLIC REASONS</strong><p>The Shema and Isaiah frame the one God; John 1:1, 14 supplies genuine incarnation. The Apostolic reading connects Matthew 28:19 with baptism in Jesus’ name in Acts 2:38, and Jesus’ real prayer in Luke 22:42 with his human mediation in 1 Timothy 2:5. Together these support its conclusion: one God genuinely incarnate, without three eternal divine persons.</p><p>That is why the Trinity is not just a fuller way of saying the Shema; it departs from it. Now you can explain the difference fairly, and come back to the wholehearted love Deuteronomy 6:5 commands.</p></div>
      <div className="ogp-doctrine-sources"><span>READ THE TEXTS BEHIND THE QUESTION</span><div>
       {['Deuteronomy 6:4-5','Isaiah 44:6','John 1:1','John 1:14','Matthew 28:19','Acts 2:38','Luke 22:42','1 Timothy 2:5'].map(ref=><button type="button" key={ref} onClick={()=>readVerse(ref)}>{ref} <LessonIcon name="context"/></button>)}
      </div></div>
     </section>}
     {current.kind==='mission'&&<><p className="ogp-prompt">The one LORD is not one option among several objects of worship. Knowing who He is shapes the devotion He calls for.</p><OG1ConsequenceJourney index={evidenceIndex} expanded={true} onReveal={()=>{}} art={<BiblicalApplicationArt index={evidenceIndex} content={content} move={move}/>} onOpenBible={readVerse}/></>}
     {current.kind==='discovery'&&(move.id==='learn'
      ?<JourneyDestinations options={current.discovery.options} selected={evidenceIndex} guided onSpeak={narration.speak} onOpenBible={readVerse}/>
      :<div className="ogp-discovery"><p className="ogp-prompt">Follow each piece of the larger picture.</p><div className="ogp-discovery-choices">{current.discovery.options.map(([label],i)=><span className={evidenceIndex===i?'is-active':''} key={label}>{label}</span>)}</div>{<div className="ogp-discovery-answer" aria-live="polite"><strong>{current.discovery.options[evidenceIndex][0]}</strong><p>{current.discovery.options[evidenceIndex][1]}</p><small>{current.discovery.closer}</small></div>}</div>)}
     {current.kind==='watch'&&<><p className="ogp-prompt">Watch for the meaning of <em>shema</em>. This is historical and language context; Jeremiah will connect it to Apostolic teaching.</p><div className="ogp-video"><OptionalLessonVideo video={current.video} onPlay={narration.stop}/></div><small>Optional · {current.video.provider} · {current.video.duration}</small></>}
     {current.kind==='videoCheck'&&<><p className="ogp-prompt">{current.check.prompt}</p><div className="ogp-options">{current.check.choices.map(c=><button type="button" key={c.id} aria-pressed={mediaChoice===c.id} onClick={()=>setMediaChoice(c.id)}>{c.label}</button>)}</div>{mediaChoice&&<p className="ogp-feedback">{mediaChoice===current.check.answerId?current.check.correctFeedback:current.check.incorrectFeedback}</p>}</>}
     {current.kind==='task'&&<>{!writingWorkspace&&move.id!=='shema-try'&&<p className="ogp-prompt">{move.prompt}</p>}
      {move.id==='shema-guide'?<ShemaPhrasePractice key={move.id} move={move} draft={form} feedback={feedback} onChange={change} onStepChange={setPracticeStep}/>:((matching||reasoning)&&<LessonActivity key={move.id} move={move} draft={form} feedback={feedback} onChange={change}/>)}
      {!written&&!matching&&!reasoning&&<div className="ogp-options">{(move.choices||[]).map(c=><button key={c.id} type="button" disabled={Boolean(feedback)} aria-pressed={form.selectedChoiceId===c.id} onClick={()=>change({selectedChoiceId:c.id})}>{c.label}</button>)}</div>}
      {written&&(writingWorkspace?(move.id==='shema-try'?<ShemaTeachBack {...writingProps}/>:<OG1ResponseWorkspace {...writingProps}/>):<textarea aria-label="Your explanation" rows={5} placeholder="Explain what the Scripture teaches in your own words." value={form.responseText||''} disabled={Boolean(feedback)||thinking} onChange={e=>change({responseText:e.target.value})}/>)}
      {feedback&&!writingWorkspace&&<OG1TeacherFeedback feedback={feedback} move={move} onReadBible={readVerse}/>}
      {error&&<p role="alert" className="ogp-error">{error}</p>}
     </>} 
    </section>
    {!writingWorkspace&&move.id!=='learn'&&<nav className="ogp-controls" aria-label="Lesson moment navigation">
     {assessment ? (feedback?<button type="button" className="ogp-action" onClick={()=>onStateChange(old=>continueTeaching(old,content))}>Continue →</button>:(move.id==='shema-guide'&&practiceStep<2?null:<button type="button" className="ogp-action" onClick={check} disabled={thinking}>{thinking?'Checking…':move.assessmentRole==='memory_recall'?'Check my recitation':written?'Discuss my explanation':'Check my connection'} →</button>))
     :<button type="button" className="ogp-action" onClick={advance} disabled={false}>{current?.kind==='witness'&&evidenceIndex<2?'Reveal the next declaration':current?.kind==='witness'?'Follow the conclusion':current?.kind==='mission'&&evidenceIndex<2?'Follow the next consequence':current?.kind==='mission'?'Bring the confession together':current?.kind==='return'?'See what the confession requires':current?.kind==='identity'?(evidenceIndex<2?['Follow the baptism passages','Follow Jesus’ prayer'][evidenceIndex]:'Now compare the interpretations'):current?.kind==='comparison'&&evidenceIndex<2?['Examine the Trinitarian reading','Examine the Apostolic reading'][evidenceIndex]:current?.kind==='comparison'?'Gather the answer to our question':current?.kind==='timeline'&&evidenceIndex<2?['Hear Jesus reaffirm it','See how Paul applies it'][evidenceIndex]:current?.kind==='timeline'?'Bring the witnesses together':current?.kind==='shema-encounter'?'Examine the words':current?.kind==='shema-manuscript'&&evidenceIndex<2?'Reveal the next phrase':current?.kind==='shema-manuscript'?'Continue':current?.kind==='shema-cinema'?'Discover what follows':current?.kind==='shema-connection'?'Why examine the word one?':current?.kind==='shema-resolution'?'Build the confession':current?.kind==='discovery'&&move.id==='learn'?(hasMoreReveals?`Meet ${['Isaiah','Jesus','Paul'][evidenceIndex]}`:'Begin Chapter 1 · The Shema'):current?.kind==='discovery'?(hasMoreReveals?'Reveal the next part':'Continue the lesson'):current?.kind==='shema-connection'?'Examine the meaning of one':current?.kind==='shema-echad'?(evidenceIndex<4?['Follow the word in Scripture','Add Isaiah’s witness','Hear Jesus repeat it','Gather what the texts establish'][evidenceIndex]:'Practice what the confession means'):current?.kind==='doctrine-summary'?'Apply what you learned':buttonText} →</button>}
     {!assessment&&(moment>0||evidenceIndex>0)&&<button type="button" className="ogp-back" onClick={back}>← Previous</button>}
     
    </nav>}
   </>}
  </main>
  {guided&&audioNotice}
  {guided&&liveEntry}
  {inlineBibleReference&&<OG1InlineBible reference={inlineBibleReference} guided={guided} standalone={standalone} onClose={()=>setInlineBibleReference(null)}/>}
 </div>;
}
