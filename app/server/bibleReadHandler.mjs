// Jeremiah reading a chapter in his own voice (owner, Dec 24 2026: "Any way for
// 'Jeremiah' to read the Bible?", "let's try cedar"). Owner-only, one chapter for
// now, behind the same gate, passkey as sermon notes, on the recording budget. The words
// come from the KJV held here, never from the page, so nobody can have him say
// anything else. Nothing is stored: the owner keeps the recording.
//   ?action=bible-read&part=N             -> audio/mpeg as it is made, with X-Parts
//   ?action=bible-check&part=N (the audio) -> {ok} or 422 'words'
//   ?action=lines-read&part=N             -> eight lesson and Practice lines (hisLines.mjs)
import {withPilotService,redisEval} from './pilotSecurity.mjs';
import {ownerOnly,readAudioBody} from './practiceTranscribeHandler.mjs';
import {createRecordingBudget} from './liveTalkHandler.mjs';
import {redisPasskeyStore,verifyOwnerPasskeySession} from './ownerPasskey.mjs';
import {voicePreviewGate} from '../prototypes/jeremiah-live/voice/voicePreviewGate.mjs';
import {isModelRetired} from './modelRetirement.mjs';
import {sendJson} from './httpUtils.mjs';
import {saidItAll} from './saidItAll.mjs';
import {LINES_HOLD_MICROS,lineParts,lineSet,recordLines} from './hisLines.mjs';
import STUDY_PASSAGES from './data/studyPassages.mjs';

export {saidItAll};

export const READ_CHAPTER='John 3';
export const READER=Object.freeze({model:'gpt-4o-mini-tts',voice:'cedar',instructions:[
 'You are Jeremiah, a warm, mature American man, reading the King James Bible aloud to one friend across a table. You know this chapter and you love it.',
 'Read every word exactly as written, in order. Add nothing and leave nothing out.',
 'Unhurried and reverent, but alive: let the meaning carry the voice. Carry a thought through its commas to the end; pause where the thought turns, not at every comma.',
 'Hold one steady, even pace from the first verse to the last. Give the small connecting lines, like "Jesus answered and said unto him", the same time as the rest; do not hurry them, and do not drag the line after.',
 'Let the people sound like people without acting voices: Nicodemus honestly puzzled, Jesus gentle and certain.',
 'Say the old words as they are read in church: "saith" as seth, "unto" lightly, "doeth" as doo-eth, "believeth" as be-leev-eth. Give the small old words every letter: canst (with its s and t, never cannot), hath, hast, doest, didst.',
].join(' ')});
export const READ_HOLD_MICROS=55_000; // about $0.015 a minute; a part is under three and a half minutes
export const CHECK_HOLD_MICROS=15_000; // $0.0045 a minute

// Where the story itself turns, and nowhere else. In eight parts he set a new pace
// at each join and the owner heard it (Dec 24 2026, "verse 9 is still slightly
// noticeable"). After 3:21 the talk with Nicodemus is over.
// He opens a new part slowly, and at a new scene that is right (owner, Dec 24 2026:
// it sounded "like a new story"). Join with a real breath; never stretch his voice.
const TURNS=[21];
export const readingParts=(verses,turns=TURNS)=>[0,...turns].map((from,i)=>verses.slice(from,turns[i]).join(' '));

const log=o=>{try{console.log(JSON.stringify({event:'bible-read',...o}));}catch{/* logging only */}};

export async function handleBibleRead(req,res,{env=process.env,store=redisPasskeyStore(redisEval),fetcher=fetch,service=withPilotService,reserve=createRecordingBudget({env}),isOwnerReq=ownerOnly,Socket=globalThis.WebSocket,pause,now=Date.now()}={}){
 const query=new URL(req.url||'/','http://x').searchParams,n=Number(query.get('part'));
 if(!voicePreviewGate(env,req).enabled||!['bible-read','bible-check','lines-read'].includes(query.get('action'))){sendJson(res,404,{ok:false,reason:'off'});return;}
 if(req.method!=='POST'){sendJson(res,405,{ok:false,reason:'method'});return;}
 const pk=await verifyOwnerPasskeySession(req,{env,store});
 if(!(isOwnerReq(req)||pk.owner)){sendJson(res,403,{ok:false,reason:'owner-only'});return;}
 const lines=query.get('action')==='lines-read',parts=lines?lineParts():readingParts(STUDY_PASSAGES[READ_CHAPTER]);
 if(!Number.isInteger(n)||n<1||n>parts.length){sendJson(res,400,{ok:false,reason:'part'});return;}
 if(!lines&&isModelRetired(READER.model,now)){sendJson(res,503,{ok:false,reason:'retired'});return;}
 if(!env.OPENAI_API_KEY){sendJson(res,503,{ok:false,reason:'missing_api_key'});return;}
 const check=query.get('action')==='bible-check',auth={Authorization:'Bearer '+env.OPENAI_API_KEY};
 let audio=null;
 if(check){
  try{audio=await readAudioBody(req,4_200_000);}catch(e){sendJson(res,e?.status===413?413:400,{ok:false,reason:'body'});return;}
  if(audio.length<2000){sendJson(res,400,{ok:false,reason:'body'});return;}
 }
 await service(req,res,'sermon',async()=>{
  try{await reserve({costMicros:lines?LINES_HOLD_MICROS:check?CHECK_HOLD_MICROS:READ_HOLD_MICROS});}
  catch(e){const used=e?.code==='budget'&&e.which;sendJson(res,used?429:503,{ok:false,reason:used?'budget':'budget-check'});return;}
  const refused=async r=>{const code=String((await r.json().catch(()=>null))?.error?.code||'');log({part:n,check,status:r.status,code:code.slice(0,60)});sendJson(res,502,{ok:false,reason:/limit|quota/.test(code)?'provider-limit':'provider-refused'});};
  if(lines){
   try{
    const made=await recordLines(parts[n-1],{fetcher,key:env.OPENAI_API_KEY,Socket,pause}),off=made.filter(m=>!m.ok).length,cost=made.reduce((t,m)=>t+m.cost,0),mp3=Buffer.concat(made.map(m=>m.mp3));
    res.statusCode=200;res.setHeader('Content-Type','audio/mpeg');res.setHeader('Cache-Control','no-store');res.setHeader('X-Parts',String(parts.length));res.setHeader('X-Unsure',String(off));res.setHeader('X-Cost',String(cost));res.setHeader('X-Set',lineSet());
    res.end(mp3);log({lines:n,status:200,off,cost,missing:made.filter(m=>m.why).map(m=>m.why.code||m.why.message),bytes:mp3.length});
   }catch(e){const code=String(e.code||'').slice(0,60);log({lines:n,status:502,code:code||e.message,says:e.says||''});sendJson(res,502,{ok:false,reason:/quota|spend|billing/.test(code)?'provider-limit':code?'provider-refused':'provider-unreachable',code,says:e.says||''});}
   return;
  }
  if(check){
   // No hint of the verse goes with it, or the check could fill in the gap itself.
   try{
    const form=new FormData();form.append('model','gpt-transcribe');form.append('response_format','json');form.append('file',new Blob([audio],{type:'audio/mpeg'}),'part.mp3');
    const r=await fetcher('https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:auth,body:form,signal:AbortSignal.timeout(50_000)});
    if(!r.ok){await refused(r);return;}
    const ok=saidItAll(parts[n-1],(await r.json())?.text||'');log({part:n,check,status:200,ok});
    sendJson(res,ok?200:422,ok?{ok}:{ok,reason:'words'});
   }catch{log({part:n,check,status:502});sendJson(res,502,{ok:false,reason:'provider-unreachable'});}
   return;
  }
  let r,sent=0;
  try{
   r=await fetcher('https://api.openai.com/v1/audio/speech',{method:'POST',headers:{...auth,'Content-Type':'application/json'},signal:AbortSignal.timeout(240_000),
    body:JSON.stringify({...READER,input:parts[n-1],response_format:'mp3'})});
   if(!r.ok){await refused(r);return;}
   res.statusCode=200;res.setHeader('Content-Type','audio/mpeg');res.setHeader('Cache-Control','no-store');res.setHeader('X-Parts',String(parts.length));
   // Passed on as it is made: a phone gives up on a request that stays silent.
   for await(const c of r.body){sent+=c.length;res.write(Buffer.from(c));}
   res.end();log({part:n,status:200,bytes:sent});
  }catch{
   log({part:n,status:502,bytes:sent});
   if(res.headersSent||sent)res.destroy?.();else sendJson(res,502,{ok:false,reason:'provider-unreachable'});
  }
 },{exposeReason:true,...(pk.owner?{verifiedOwner:{secret:pk.secret}}:{})});
}
