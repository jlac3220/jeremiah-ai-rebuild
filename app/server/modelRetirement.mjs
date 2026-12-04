// Provider model retirement dates (assignment #81 7385780623, item 3).
//
// EVIDENCE STATUS: the gpt-4o-mini-tts date comes from ChatGPT's citation of
// the provider's text-to-speech guide in #81 7384854055. Claude's build
// sandbox could not open the provider documentation, so the date is
// documentation-cited, NOT independently verified and NOT live-validated.
// Correct it here, through a reviewed commit, if the official page differs.
//
// Used to fail closed and gracefully, never to call a retired model:
//  - narration: after retirement, a cache miss serves no new audio (the
//    lesson shows its captions); cached and committed clips keep playing;
//  - live voice preview: a paid approval may not outlive the TTS model.
export const MODEL_RETIREMENTS=Object.freeze({
 'gpt-4o-mini-tts':Object.freeze({
  retiresAt:'2027-01-06T00:00:00Z',
  successor:'gpt-realtime-2.1-mini (generative; needs the verbatim gate, docs/TTS_SUCCESSOR_ASSESSMENT.md)',
  evidence:'#81 7384854055 (ChatGPT, provider TTS guide); unverified by Claude',
 }),
 // Same shutdown notice (deprecations page, DOC-SNIPPET in
 // prototypes/jeremiah-live/STREAMING_TTS_PROVIDERS.md). Used only by the
 // character-billed Live speech profile (#81 7414709458).
 'tts-1':Object.freeze({
  retiresAt:'2027-01-06T00:00:00Z',
  successor:'none on /v1/audio/speech (STREAMING_TTS_PROVIDERS.md)',
  evidence:'provider deprecations page via search summary; unverified by Claude',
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
