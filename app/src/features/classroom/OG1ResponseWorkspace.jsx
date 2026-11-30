import {useCallback,useEffect,useId,useRef,useState} from 'react';
import {flushSync} from 'react-dom';
import LessonIcon from '../../shared/lesson/LessonIcon';
import OG1VoiceResponse from './OG1VoiceResponse';
import OG1VoiceReview,{OG1VoiceConfirm} from './OG1VoiceReview';
import {loadTakes,saveTakes} from './voiceTranscriptReview';
import {normalizeSpokenTranscript} from '../../core/classroom/transcriptNormalization';
import useSpeechDictation,{microphoneCapability} from './useSpeechDictation';
import './OG1ResponseWorkspace.css';

const INPUT_MODE_KEY='og1.voice.inputMode';

export function OG1TeacherFeedback({feedback,move,onReadBible}) {
 if(!feedback)return null;
 const unscored=feedback.verdict==='unscored'||['fallback','service-unavailable'].includes(feedback.source);
 const source=unscored?'Assessment unavailable':feedback.source==='lesson'
  ?move.assessmentRole==='memory_recall'?'KJV recall check':'Authored activity feedback'
  :feedback.source==='openai'?'Meaning-based assessment':'Assessment feedback';
 const status=unscored?'Saved · not assessed':feedback.recallStatus==='close'?'Close — check the wording':feedback.supportedPass?'Supported practice':
  feedback.verdict==='strong'?'Connection established':feedback.verdict==='weak'?'A connection to revisit':'Keep developing your explanation';
 return <section className="og2-teacher" data-status={unscored?'unscored':feedback.verdict} aria-label="Jeremiah feedback" role="status">
  <header><span aria-hidden="true" className="og2-teacher-mark">J</span><div><strong>Jeremiah responds</strong><small>{source}</small></div></header>
  <h3>{status}</h3>
  <p>{feedback.teacherMessage}</p>
  {feedback.recallStatus==='close'&&feedback.recallDifferences?.length>0&&<ul className="og2-recall-diff" aria-label="Words that differ from the KJV">{feedback.recallDifferences.map((d,index)=><li key={index}>{d.type==='missing'?<>Missing word: <strong>“{d.expected}”</strong></>:d.type==='extra'?<>Extra word: <strong>“{d.given}”</strong></>:<>You said <strong>“{d.given}”</strong>; the KJV reads <strong>“{d.expected}”</strong></>}</li>)}</ul>}
  {feedback.itemResults?.length>0&&<ul>{feedback.itemResults.map((result,index)=><li key={result.id}>
   <strong>{result.correct?'Connected':'Revisit'} · {move.interaction?.items?.[index]?.label||result.id}</strong>
   <span>{result.message}</span>
  </li>)}</ul>}
  {feedback.followUpPrompt&&feedback.followUpPrompt!==move.prompt&&<p className="og2-teacher-next"><strong>Next step</strong>{feedback.followUpPrompt}</p>}
  {(move.assessmentRole==='memory_recall'||move.scripture?.[0]?.reference)&&onReadBible&&<button type="button" onClick={()=>onReadBible(move.assessmentRole==='memory_recall'?'Deuteronomy 6:4':move.scripture[0].reference)}><LessonIcon name="context"/>{move.assessmentRole==='memory_recall'?'Review the KJV verse in context':'Revisit the Scripture'}</button>}
 </section>;
}

export default function OG1ResponseWorkspace({move,value,onChange,disabled,feedback,onReadBible,actions,guidance,usedSupport,onUseSupport,title}) {
 const [supportOpen,setSupportOpen]=useState(false);
 const id=useId();
 const recall=move.assessmentRole==='memory_recall';
 const label=recall?'Your recitation of Deuteronomy 6:4':'Your explanation';
 const hasSupport=!recall&&Boolean(guidance||move.supportSteps?.length);
 const [takes,setTakes]=useState(()=>loadTakes(move.id));
 const [confirming,setConfirming]=useState(false);
 const confirmedRef=useRef(null);
 const pendingButtonRef=useRef(null);
 const updateTakes=useCallback(update=>setTakes(previous=>{const next=update(previous);saveTakes(move.id,next);return next;}),[move.id]);
 const onTake=useCallback(take=>updateTakes(previous=>[...previous,take]),[updateTakes]);
 const onIssueRef=useRef(null);
 const onIssue=useCallback(kind=>onIssueRef.current?.(kind),[]);
 // Spoken words get contextual spelling and punctuation before they appear in
 // the box (here/hear, won/one, Acts 2:38). Context is only what is already on
 // screen: the prompt and this moment's Scripture. A recall item's expected
 // answer is never passed in, so it cannot shape the transcript.
 const referenceText=[move.prompt,...(move.scripture||[]).map(s=>s?.text)].filter(Boolean).join(' ');
 const normalize=useCallback((raw,options)=>normalizeSpokenTranscript(raw,{...options,referenceText}),[referenceText]);
 const speech=useSpeechDictation({value,onChange,disabled,onTake,onIssue,normalize});
 // Voice or typing, remembered for this tab. A microphone failure switches to
 // typing and focuses the box (a phone keyboard may still need a tap).
 const [inputMode,setInputModeState]=useState(()=>{try{return sessionStorage.getItem(INPUT_MODE_KEY)==='type'?'type':'voice';}catch{return 'voice';}});
 const setInputMode=useCallback(next=>{setInputModeState(next);try{sessionStorage.setItem(INPUT_MODE_KEY,next);}catch{/* per-tab convenience only */}},[]);
 const focusBox=useCallback(()=>setTimeout(()=>document.getElementById(id+'-response')?.focus(),0),[id]);
 useEffect(()=>{onIssueRef.current=()=>{setInputMode('type');focusBox();};},[setInputMode,focusBox]);
 // A desktop browser with no voice path starts in typing, with the reason
 // shown, without moving focus or asking for anything.
 const noVoice=speech.mode==='keyboard'&&!microphoneCapability().touch;
 const effectiveInput=speech.issue||noVoice?'type':inputMode;
 async function chooseType(){await speech.stopAndFlush();setInputMode('type');focusBox();}
 // Voice is the primary answer method (owner direction, Nov 30 2026): an
 // unanswered spoken-answer question shows only the microphone. The text box
 // appears once there are words to review or edit, when typing is chosen or
 // forced by a microphone issue, or when the phone keyboard's own microphone
 // is the voice path (it needs the box). Existing answers always stay visible.
 const [boxRevealed,setBoxRevealed]=useState(false);
 const hasText=Boolean((value||'').trim());
 const showBox=effectiveInput==='type'||hasText||boxRevealed||speech.mode==='keyboard'||Boolean(feedback);
 // Called inside the tap that opens keyboard dictation, so the box exists
 // before it is focused (iOS opens the keyboard only within the gesture).
 const revealBox=useCallback(()=>flushSync(()=>setBoxRevealed(true)),[]);
 // A spoken answer is graded only after the learner confirms the exact words.
 // Typed-only answers keep the existing one-tap check.
 const spoken=takes.some(take=>!take.removed);
 function intercept(event){
  if(disabled)return;
  const button=event.target.closest?.('button.ogp-action');
  if(!button||button.disabled)return;
  const needsConfirm=spoken&&Boolean((value||'').trim())&&confirmedRef.current!==value;
  if(!speech.isRecording()&&!needsConfirm)return;
  event.preventDefault();event.stopPropagation();
  pendingButtonRef.current=button;
  // Submitting while recording: finish recording and write the last words
  // first, then ask the learner to confirm the full answer.
  speech.stopAndFlush().then(()=>setConfirming(true));
 }
 function confirm(){
  confirmedRef.current=value;setConfirming(false);
  const button=pendingButtonRef.current;pendingButtonRef.current=null;
  setTimeout(()=>{if(button?.isConnected&&!button.disabled)button.click();},30);
 }
 function keepEditing(){setConfirming(false);pendingButtonRef.current=null;document.getElementById(id+'-response')?.focus();}
 function toggleSupport(){
  if(!supportOpen&&!feedback)onUseSupport?.();
  setSupportOpen(open=>!open);
 }
 return <section className="og2-workspace" data-mode={recall?'recall':'explanation'} aria-label={recall?'Independent Scripture recall':'Scripture explanation workspace'}>
  <header className="og2-workspace-heading"><span>{recall?'RECALL THE WORDS':usedSupport?'SUPPORTED EXPLANATION':'EXPLAIN THE CONNECTION'}</span><h2>{title||move.title}</h2></header>
  <div className="og2-workspace-grid">
   <div className="og2-task-brief"><span className="og2-task-label">Your task</span><p id={id+'-prompt'}>{move.prompt}</p>
    {recall&&<div className="og2-recall-note"><LessonIcon name="context"/><span>Memory recall and explanation are separate. Review the KJV after checking your attempt.</span></div>}
   </div>
   <div className="og2-writing-desk">
    <OG1VoiceResponse speech={speech} value={value} disabled={disabled} textareaId={id+'-response'} inputMode={effectiveInput} noVoice={noVoice} onChooseType={chooseType} onChooseVoice={()=>{setBoxRevealed(false);setInputMode('voice');}} onRevealBox={revealBox}/>
    {showBox&&<>
     <div className="og2-writing-meta"><label htmlFor={id+'-response'}>{label}</label>{usedSupport&&!recall&&<span>Supported attempt</span>}</div>
     <textarea id={id+'-response'} aria-describedby={id+'-prompt'} value={value||''} disabled={disabled} readOnly={speech.listening} onChange={event=>onChange(event.target.value)} rows={recall?4:6}
      placeholder={effectiveInput==='voice'?'Your words will appear here. Edit anything misheard.':recall?'Type the entire verse from memory…':'Type your explanation in your own words…'}/>
     <div className="og2-save-state"><span>{(value||'').trim()?value.trim().split(/\s+/).length+' words':''}</span><span>Saved as you go</span></div>
    </>}
    <OG1VoiceReview speech={speech} value={value||''} takes={takes} disabled={disabled||confirming} textareaId={id+'-response'}
     onRemoved={takeId=>updateTakes(previous=>previous.map(take=>take.id===takeId?{...take,removed:true}:take))}
     onUntidied={takeId=>updateTakes(previous=>previous.map(take=>take.id===takeId?{...take,untidied:true}:take))}
     onRetry={()=>speech.start()}/>
    {confirming&&!disabled&&<OG1VoiceConfirm value={value||''} onConfirm={confirm} onCancel={keepEditing}/>}
    <OG1TeacherFeedback feedback={feedback} move={move} onReadBible={onReadBible}/>
    <nav hidden={confirming&&!disabled} className="ogp-controls og2-workspace-actions" aria-label="Lesson moment navigation" onClickCapture={intercept}>{actions}</nav>
    {hasSupport&&<div className="og2-support">
     <button type="button" aria-expanded={supportOpen} aria-controls={id+'-support'} onClick={toggleSupport}><LessonIcon name="context"/>{supportOpen?'Close teaching support':'Open teaching support'}<span aria-hidden="true">{supportOpen?'−':'+'}</span></button>
     {usedSupport&&<small>Support used · this remains a supported attempt after closing.</small>}
     {supportOpen&&<aside id={id+'-support'} aria-label="Teaching support"><p className="og2-support-note">Use this guidance to develop your reasoning. Supported work is kept distinct from independent evidence.</p>{guidance}{move.supportSteps?.length>0&&<ol>{move.supportSteps.map(step=><li key={step}>{step}</li>)}</ol>}</aside>}
    </div>}
   </div>
  </div>
 </section>;
}
