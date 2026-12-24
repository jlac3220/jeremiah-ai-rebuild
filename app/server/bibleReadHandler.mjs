// Jeremiah reading a chapter in his own voice (owner, Dec 24 2026: "Any way for
// 'Jeremiah' to read the Bible?", "let's try cedar"). Owner-only, one chapter for
// now, behind the same gate, passkey and Live budget as sermon notes. The words
// come from the KJV held here, never from the page, so nobody can have him say
// anything else. Nothing is stored: the owner keeps the recording.
//   ?action=bible-read&part=N -> audio/mpeg, with X-Parts
import {withPilotService,redisEval} from './pilotSecurity.mjs';
import {ownerOnly} from './practiceTranscribeHandler.mjs';
import {createLiveBudget} from './liveTalkHandler.mjs';
import {redisPasskeyStore,verifyOwnerPasskeySession} from './ownerPasskey.mjs';
import {voicePreviewGate} from '../prototypes/jeremiah-live/voice/voicePreviewGate.mjs';
import {isModelRetired} from './modelRetirement.mjs';
import {sendJson} from './httpUtils.mjs';
import STUDY_PASSAGES from './data/studyPassages.mjs';

export const READ_CHAPTER='John 3';
export const READER=Object.freeze({model:'gpt-4o-mini-tts',voice:'cedar',instructions:[
 'You are Jeremiah, a warm, mature American man, reading the King James Bible aloud to one friend across a table. You know this chapter and you love it.',
 'Read every word exactly as written, in order. Add nothing and leave nothing out.',
 'Unhurried and reverent, but alive: let the meaning carry the voice. Carry a thought through its commas to the end; pause where the thought turns, not at every comma.',
 'Let the people sound like people without acting voices: Nicodemus honestly puzzled, Jesus gentle and certain.',
 'Say the old words as they are read in church: "saith" as seth, "unto" lightly, "doeth" as doo-eth, "believeth" as be-leev-eth.',
].join(' ')});
export const READ_HOLD_MICROS=37_500; // about $0.015 a minute to read and $0.0045 to check; a part is under two minutes

// Whole sentences, a paragraph or so at a time, so his voice can rise and fall
// across verses instead of starting over at each one.
export function readingParts(verses,least=450,most=1100){
 const parts=[];let now='';
 for(const v of verses){
  if(now&&now.length+v.length>most){parts.push(now);now='';}
  now+=(now?' ':'')+v;
  if(now.length>=least&&/[.?!]["')\u2019\u201d]*$/.test(now)){parts.push(now);now='';}
 }
 if(now)parts.push(now);
 return parts;
}
// Word for word. His first John 3 left out "so is every one that is born of the
// Spirit" (Dec 24 2026), so every part is written back out and compared with the
// verse. Spelling differs (Judea, says); a run of missing or extra words does not pass.
const words=t=>t.toLowerCase().replace(/[\u2018\u2019']/g,'').match(/[a-z\u00e6]+/g)||[];
export function saidItAll(text,heard){
 const a=words(text),b=words(heard),n=a.length,m=b.length,t=Array.from({length:n+1},()=>new Uint16Array(m+1));
 for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)t[i][j]=a[i]===b[j]?t[i+1][j+1]+1:Math.max(t[i+1][j],t[i][j+1]);
 let i=0,j=0,lost=0,extra=0;
 const gap=()=>lost-extra>=3||extra-lost>=3||lost>=7;
 while(i<n||j<m){
  if(i<n&&j<m&&a[i]===b[j]){if(gap())return false;lost=extra=0;i++;j++;}
  else if(j>=m||(i<n&&t[i+1][j]>=t[i][j+1])){lost++;i++;}
  else{extra++;j++;}
 }
 return !gap()&&t[0][0]>=n*.85;
}
const log=o=>{try{console.log(JSON.stringify({event:'bible-read',...o}));}catch{/* logging only */}};

export async function handleBibleRead(req,res,{env=process.env,store=redisPasskeyStore(redisEval),fetcher=fetch,service=withPilotService,reserve=createLiveBudget({env}),isOwnerReq=ownerOnly,now=Date.now()}={}){
 const query=new URL(req.url||'/','http://x').searchParams,n=Number(query.get('part'));
 if(!voicePreviewGate(env,req).enabled||query.get('action')!=='bible-read'){sendJson(res,404,{ok:false,reason:'off'});return;}
 if(req.method!=='POST'){sendJson(res,405,{ok:false,reason:'method'});return;}
 const pk=await verifyOwnerPasskeySession(req,{env,store});
 if(!(isOwnerReq(req)||pk.owner)){sendJson(res,403,{ok:false,reason:'owner-only'});return;}
 const parts=readingParts(STUDY_PASSAGES[READ_CHAPTER]);
 if(!Number.isInteger(n)||n<1||n>parts.length){sendJson(res,400,{ok:false,reason:'part'});return;}
 if(isModelRetired(READER.model,now)){sendJson(res,503,{ok:false,reason:'retired'});return;}
 if(!env.OPENAI_API_KEY){sendJson(res,503,{ok:false,reason:'missing_api_key'});return;}
 await service(req,res,'sermon',async()=>{
  try{await reserve({costMicros:READ_HOLD_MICROS});}
  catch(e){const used=e?.code==='budget'&&e.which;sendJson(res,used?429:503,{ok:false,reason:used?'budget':'budget-check'});return;}
  let r,bytes;
  try{
   r=await fetcher('https://api.openai.com/v1/audio/speech',{method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},signal:AbortSignal.timeout(38_000),
    body:JSON.stringify({...READER,input:parts[n-1],response_format:'mp3'})});
   if(!r.ok){const code=(await r.json().catch(()=>null))?.error?.code;log({part:n,status:r.status,code:String(code||'').slice(0,60)});sendJson(res,502,{ok:false,reason:/limit|quota/.test(code||'')?'provider-limit':'provider-refused'});return;}
   bytes=Buffer.from(await r.arrayBuffer());
  }catch{log({part:n,status:502});sendJson(res,502,{ok:false,reason:'provider-unreachable'});return;}
  if(bytes.length<2000){sendJson(res,502,{ok:false,reason:'empty'});return;}
  // No hint of the verse goes with it, or the check could fill in the gap itself.
  let checked='no';
  try{
   const form=new FormData();form.append('model','gpt-transcribe');form.append('response_format','json');form.append('file',new Blob([bytes],{type:'audio/mpeg'}),'part.mp3');
   const c=await fetcher('https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY},body:form,signal:AbortSignal.timeout(16_000)});
   const heard=c.ok&&(await c.json())?.text;
   if(heard){if(!saidItAll(parts[n-1],heard)){log({part:n,status:200,code:'words'});sendJson(res,422,{ok:false,reason:'words'});return;}checked='yes';}
  }catch{/* sent on unchecked, and marked so */}
  log({part:n,status:200,bytes:bytes.length,checked});
  res.statusCode=200;res.setHeader('Content-Type','audio/mpeg');res.setHeader('Cache-Control','no-store');res.setHeader('X-Parts',String(parts.length));res.setHeader('X-Checked',checked);res.end(bytes);
 },{exposeReason:true,...(pk.owner?{verifiedOwner:{secret:pk.secret}}:{})});
}
