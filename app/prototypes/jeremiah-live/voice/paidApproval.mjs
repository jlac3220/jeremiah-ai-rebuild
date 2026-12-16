import {ownerRenewal, renewedOwnerPreview} from './ownerRenewal.mjs';
// Paid-activation approval for the Jeremiah Live voice preview AND the
// real-provider latency benchmark (assignment #81 7384207221).
//
// Owner decision (relayed #81 7384207221): ONE cumulative $3 hard cap covers
// the 120-turn benchmark and the preview together; it is not raised.
// Before any paid call the owner requires: verified prices, model and voice,
// owner-only authenticated access, an approval expiry and ledger enforcement.
//
// This is a COMMITTED record, deliberately not an environment variable. It
// changes only through a reviewed commit that names the approving owner
// comment. While `approved` is false (shipped), the route refuses every
// session and makes no provider call, whatever the deployment settings say.
// The env can only LOWER the cap; prices in env must EQUAL the approved ones.

import {createHash} from 'node:crypto';
import {NARRATOR} from '../../../server/narrationHandler.mjs';

// The EXACT models the adapters call (voiceAdapters.mjs re-exports this as
// VOICE_MODELS). The approval must name these same models, and its prices
// are read for these same models (Codex #99 7386152850 finding 4).
export const ADAPTER_MODELS=Object.freeze({transcribe:'whisper-1',moderation:'omni-moderation-latest',tts:NARRATOR.model});

// Single cumulative cap shared by the preview route and the benchmark. Both
// reserve against the same Redis counters (voiceLedger.mjs VOICE_LEDGER.prefix).
export const SHARED_CAP_CENTS=300;

// Server-configured TTS voice. Owner: "Marin preferred, not Ash; verify
// compatibility, don't silently substitute." Only voices in this list can be
// configured; anything else is a blocker, never a fallback.
//
// SPEECH PROFILES (assignment #81 7414709458: "resolve the missing
// enforceable pre-call speech cost bound ... no estimated average as a cap").
// Each configured voice names exactly ONE model and ONE billing basis. A
// voice is never swapped for another: the owner picks the voice, explicitly,
// in the environment AND in the committed approval.
//  - marin: gpt-4o-mini-tts. Billed per AUDIO OUTPUT TOKEN. The provider
//    documents an input limit only (2,000 tokens) and no output or duration
//    limit, so no pre-call ceiling exists. A per-clip figure would be an
//    estimate, so paid activation is REFUSED ('tts-cost-bound-unenforceable').
//  - onyx: tts-1. Billed per INPUT CHARACTER ($ per 1M characters). The cost
//    is fixed by the text before the call: the reservation is the UTF-8 byte
//    length of the exact authorized input (never below the provider's
//    character count however it counts) times the approved price.
//    tts-1 takes no `instructions`, so none are sent.
export const TTS_PROFILES=Object.freeze({
 marin:Object.freeze({voice:'marin',model:'gpt-4o-mini-tts',billing:'audio-output-tokens',enforceablePreCallBound:false,instructions:true,priceKey:'maxAuthoredClipUsd'}),
 onyx:Object.freeze({voice:'onyx',model:'tts-1',billing:'input-characters',enforceablePreCallBound:true,instructions:false,priceKey:'usdPerMillionChars'}),
});
export const TTS_VOICES=Object.freeze(Object.keys(TTS_PROFILES));
export const DEFAULT_TTS_VOICE='marin';
export function configuredVoice(env={}){
 const raw=env.JEREMIAH_LIVE_VOICE_TTS_VOICE;
 const voice=raw===undefined||raw===''?DEFAULT_TTS_VOICE:String(raw).trim().toLowerCase();
 const allowed=Object.hasOwn(TTS_PROFILES,voice);
 return {voice,allowed,profile:allowed?TTS_PROFILES[voice]:null};
}
export const ttsProfileForModel=model=>Object.values(TTS_PROFILES).find(p=>p.model===model)||null;
// The EXACT models the adapters call for this environment's voice.
export function adapterModelsFor(env={}){
 const p=configuredVoice(env).profile;
 return Object.freeze({...ADAPTER_MODELS,tts:p?p.model:null});
}
// UTF-8 bytes >= Unicode code points >= UTF-16 units / 2, and >= grapheme
// count: an upper bound on any definition of "characters".
export const billableCharsUpperBound=text=>Buffer.byteLength(String(text),'utf8');
// Exact pre-call micro-dollar ceiling for ONE speech request, or a thrown
// fixed code. `pricing` is the APPROVED pricing record.
export function ttsReservationMicros({pricing,model,text,maxChars}){
 const f=code=>Object.assign(new Error(code),{status:503,code});
 const prof=ttsProfileForModel(model);
 if(!prof)throw f('model_not_approved');
 if(!prof.enforceablePreCallBound)throw f('tts_cost_bound_unenforceable');
 if(typeof text!=='string'||!text||(Number.isFinite(maxChars)&&text.length>maxChars))throw f('tts_text');
 const price=pricing?.[model]?.[prof.priceKey];
 // Sanity ceiling: $100 per 1M characters (list price is $15).
 if(!(Number.isFinite(price)&&price>0&&price<=100))throw f('pricing_not_configured');
 // $X per 1M characters = X micro-dollars per character.
 return Math.ceil(billableCharsUpperBound(text)*price);
}

export const VOICE_PAID_APPROVAL=Object.freeze({
 approved:false,
 approvalRef:null,          // e.g. '#70 7390000000' (the owner's approving comment)
 approvedBy:null,           // 'owner'
 expiresAt:null,            // ISO date-time; paid calls stop after it
 capCents:SHARED_CAP_CENTS, // may be lower, never higher
 voice:DEFAULT_TTS_VOICE,
 // Marin + gpt-4o-mini-tts compatibility must be confirmed from the
 // provider's current documentation or a first approved call, and recorded
 // here with its evidence. Not verifiable from the build sandbox.
 voiceVerified:false,voiceEvidence:null,
 models:Object.freeze({transcribe:'whisper-1',moderation:'omni-moderation-latest',tts:'gpt-4o-mini-tts',teacher:null}),
 // Exact verified unit prices, copied from the provider's pricing page on
 // the date of approval (with a link in pricingEvidence). Must equal the
 // PILOT_MODEL_PRICING_JSON entries the route reserves with.
 pricing:null,pricingEvidence:null,
 // The owner-run real-provider latency benchmark is approved by THIS same
 // committed record (never by a caller-supplied file; Codex #97 7385937288
 // finding 1). It uses the models, voice, prices, expiry and shared cap above.
 benchmark:Object.freeze({approved:false,maxTurns:120}),
});

// The owner authorized this one protected preview, with a $1 trial limit.
const OWNER_TRIAL_BRANCHES=new Set(['claude/modest-knuth-suj0aa','codex/jeremiah-iphone-trial']);
const OWNER_TRIAL_PAID_APPROVAL=Object.freeze({
 approved:true,
 approvalRef:'#81 7415242320',
 approvedBy:'owner',
 expiresAt:'2026-12-10T20:00:00Z',
 capCents:100,
 voice:'onyx',
 voiceVerified:true,
 voiceEvidence:'https://developers.openai.com/api/docs/guides/text-to-speech',
 models:Object.freeze({transcribe:'whisper-1',moderation:'omni-moderation-latest',tts:'tts-1',teacher:'gpt-6-luna'}),
 pricing:Object.freeze({
  'whisper-1':Object.freeze({transcriptionUsdPerMinute:0.006}),
  'tts-1':Object.freeze({usdPerMillionChars:15}),
  'gpt-6-luna':Object.freeze({inputUsdPerMillion:0.10,outputUsdPerMillion:0.50}),
 }),
 pricingEvidence:'https://developers.openai.com/api/docs/models/whisper-1, https://developers.openai.com/api/docs/models/tts-1, https://developers.openai.com/api/docs/models/gpt-6-luna',
 benchmark:Object.freeze({approved:false,maxTurns:120}),
});

const renewedPaidApproval = Object.freeze({...OWNER_TRIAL_PAID_APPROVAL, ...ownerRenewal, capCents:200});
export function voicePreviewPaidApproval(env={}){
 if(renewedOwnerPreview(env)) return renewedPaidApproval;
 return env.VERCEL==='1'&&env.VERCEL_ENV==='preview'&&OWNER_TRIAL_BRANCHES.has(env.VERCEL_GIT_COMMIT_REF)
  ?OWNER_TRIAL_PAID_APPROVAL:VOICE_PAID_APPROVAL;
}

// Stable identity of an approval record: sha256 of its canonical JSON. The
// benchmark's durable turn counter is keyed by it, so replaying the same
// approval cannot reset its limits (Codex #97 finding 2).
const canonical=v=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v??null);
export const approvalIdentity=a=>createHash('sha256').update(canonical(a)).digest('hex').slice(0,32);
// Expiry check used immediately before EVERY paid attempt (Codex #97 finding
// 3, #99 finding 3). Fixed code; true only for an approved, unexpired record.
export function approvalLive(a,now=Date.now()){
 if(!a||a.approved!==true)return false;
 const exp=Date.parse(a.expiresAt);
 return Number.isFinite(exp)&&now<exp;
}
// Verified POSITIVE unit price of `key` for `model` in the approval, or null.
// A zero, negative, missing or non-finite price is never accepted for a paid
// stage (Codex #99 finding 5).
export function approvedPrice(a,model,key){
 const v=a?.pricing?.[model]?.[key];
 return Number.isFinite(v)&&v>0?v:null;
}

const REF=/^#(70|81) \d{6,}$/;
// Fixed codes only. `now` is a wall-clock ms timestamp.
export function paidApprovalBlockers(approval,{env={},now=Date.now(),adapterModels=adapterModelsFor(env)}={}){
 const a=approval,b=[];
 if(!a||a.approved!==true){b.push('paid-not-approved');return b;}
 if(typeof a.approvalRef!=='string'||!REF.test(a.approvalRef))b.push('approval-ref-invalid');
 if(a.approvedBy!=='owner')b.push('not-owner-approved');
 const exp=Date.parse(a.expiresAt);
 if(!Number.isFinite(exp))b.push('approval-no-expiry');else if(exp<=now)b.push('approval-expired');
 if(!(Number.isSafeInteger(a.capCents)&&a.capCents>0&&a.capCents<=SHARED_CAP_CENTS))b.push('approval-cap-invalid');
 const v=configuredVoice(env);
 if(!v.allowed||a.voice!==v.voice)b.push('voice-not-approved');
 if(a.voiceVerified!==true||typeof a.voiceEvidence!=='string'||!a.voiceEvidence)b.push('voice-unverified');
 const m=a.models||{};
 if(m.teacher!==env.JEREMIAH_OPENAI_MODEL_FAST)b.push('teacher-model-not-approved');
 // The approval must name the EXACT models the adapters call.
 for(const k of ['transcribe','moderation','tts'])if(!adapterModels?.[k]||m[k]!==adapterModels[k])b.push('model-not-approved:'+k);
 const budget=Number(env.JEREMIAH_LIVE_VOICE_BUDGET_CENTS);
 if(Number.isSafeInteger(a.capCents)&&!(budget>0&&budget<=a.capCents))b.push('budget-exceeds-approval');
 // Prices: every reserved stage's env price must equal the approved price.
 let env_={};try{env_=JSON.parse(env.PILOT_MODEL_PRICING_JSON||'{}');}catch{env_={};}
 const p=a.pricing||{};
 const same=(model,key)=>Number.isFinite(p?.[model]?.[key])&&p[model][key]>0&&env_?.[model]?.[key]===p[model][key];
 if(typeof a.pricingEvidence!=='string'||!a.pricingEvidence)b.push('pricing-unverified');
 if(!same(m.transcribe,'transcriptionUsdPerMinute'))b.push('price-mismatch:transcribe');
 const prof=ttsProfileForModel(m.tts);
 if(!prof||!same(m.tts,prof.priceKey))b.push('price-mismatch:tts');
 // No estimated cap: a speech model with no documented pre-call ceiling
 // cannot be activated for paid use (#81 7414709458).
 if(prof&&!prof.enforceablePreCallBound)b.push('tts-cost-bound-unenforceable');
 if(prof&&a.voice!==prof.voice)b.push('voice-model-mismatch');
 if(!m.teacher||!same(m.teacher,'inputUsdPerMillion')||!same(m.teacher,'outputUsdPerMillion'))b.push('price-mismatch:teacher');
 return b;
}

// Verified provider facts gathered for the approval (#81 7391299705, ChatGPT,
// 2026-12-03, from the provider's model pages). This is EVIDENCE, not an
// approval: VOICE_PAID_APPROVAL above stays approved:false until a reviewed
// commit names the owner's approving comment. One fact is still missing:
// a documented per-clip ceiling for gpt-4o-mini-tts audio output. Either its
// documented maximum output tokens or its audio tokens per second would give
// one (see ttsClipBoundUsd). No bound is invented here.
export const VERIFIED_PRICE_EVIDENCE=Object.freeze({
 checkedAt:'2026-12-03',ref:'#81 7391299705',
 teacher:Object.freeze({model:'gpt-6-luna',inputUsdPerMillion:0.10,outputUsdPerMillion:0.50,source:'https://developers.openai.com/api/docs/models/gpt-6-luna'}),
 transcribe:Object.freeze({model:'whisper-1',transcriptionUsdPerMinute:0.006,source:'https://developers.openai.com/api/docs/models/whisper-1'}),
 tts:Object.freeze({model:'gpt-4o-mini-tts',textInputUsdPerMillion:0.60,audioOutputUsdPerMillion:12,source:'https://developers.openai.com/api/docs/models/gpt-4o-mini-tts',
  voice:'marin',voiceSource:'provider speech reference (#81 7391299705)',
  maxAuthoredClipUsd:null,missing:'documented max output tokens, or audio tokens per second'}),
});
// Upper bound for ONE authored clip from documented token limits only.
// maxInputTokens/maxOutputTokens must be the model's DOCUMENTED limits (or a
// tighter documented figure); returns null rather than guessing.
export function ttsClipBoundUsd({maxInputTokens,maxOutputTokens}={},e=VERIFIED_PRICE_EVIDENCE.tts){
 if(!(Number.isSafeInteger(maxInputTokens)&&maxInputTokens>0&&Number.isSafeInteger(maxOutputTokens)&&maxOutputTokens>0))return null;
 return Math.ceil(maxInputTokens*e.textInputUsdPerMillion+maxOutputTokens*e.audioOutputUsdPerMillion)/1e6;
}
