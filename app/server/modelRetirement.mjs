// Provider model retirement dates (assignment #81 7385780623, item 3).
//
// Ported unchanged in behaviour from codex/jeremiah-iphone-trial for the live
// pilot (#160 follow-up). EVIDENCE: the Jan 6, 2027 Speech API shutdown was
// verified against the provider deprecations page in #69 7440010198.
// Correct it here, through a reviewed commit, if the official page changes.
//
// Used to fail closed and gracefully, never to call a retired model:
//  - narration: after retirement, a cache miss serves no new audio (the
//    lesson shows its captions); cached and committed clips keep playing;
//  - live voice preview: a paid approval may not outlive the TTS model.
export const MODEL_RETIREMENTS=Object.freeze({
 'gpt-4o-mini-tts':Object.freeze({
  retiresAt:'2027-01-06T00:00:00Z',
  successor:'gpt-audio-1.5 in ash behind the verbatim gate (server/narrationSuccessor.mjs, docs/NARRATION_SUCCESSOR.md)',
  evidence:'#69 7440010198 (provider deprecations page) and #81 7384854055',
 }),
 // Same shutdown notice (deprecations page, DOC-SNIPPET in
 // prototypes/jeremiah-live/STREAMING_TTS_PROVIDERS.md). Used only by the
 // character-billed Live speech profile (#81 7414709458).
 'tts-1':Object.freeze({
  retiresAt:'2027-01-06T00:00:00Z',
  successor:'none on /v1/audio/speech (STREAMING_TTS_PROVIDERS.md)',
  evidence:'#69 7440010198 (provider deprecations page)',
 }),
});

export function retirementOf(model){return MODEL_RETIREMENTS[model]||null;}

// True when the model must no longer be called at `now` (ms).
export function isModelRetired(model,now=Date.now()){
 const r=retirementOf(model);if(!r)return false;
 const t=Date.parse(r.retiresAt);
 return Number.isFinite(t)&&now>=t;
}

// Fixed code when an approval would run past a model's retirement.
export function approvalOutlivesModel({model,expiresAt}){
 const r=retirementOf(model);if(!r)return false;
 const exp=Date.parse(expiresAt),t=Date.parse(r.retiresAt);
 return Number.isFinite(exp)&&Number.isFinite(t)&&exp>t;
}
