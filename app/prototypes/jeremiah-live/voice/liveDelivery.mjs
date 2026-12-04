// Jeremiah Live: conversational delivery profile (#125, assignment #81
// 7423297397). SERVER ONLY.
//
// Until #125, Live borrowed the LESSON NARRATOR's settings (narrationHandler
// NARRATOR): speed 0.93 and, for instruction-capable voices, the Ash
// "deep, resonant, unhurried documentary narration" instructions. That suits
// a recorded lesson, not a back-and-forth conversation (owner feedback:
// "robotic introduction, flat inflection, answers that sound like
// recitation"; direction #122 7417571754: "a friend, caring teacher,
// concerned leader, diligent instructor").
//
// This profile is Live-only. Lesson narration, Practice clips and the
// narration freeze manifest keep NARRATOR unchanged.
//
// WHAT IT CAN AND CANNOT CHANGE, under the existing safety and spend rules:
//  - The TEXT is never changed here. TTS input is still exactly the text the
//    turn authorizer approved and the speech channel redeemed; captions equal
//    it. Inflection on a voice without `instructions` (tts-1) can only come
//    from how the approved text is written (teacher guidance, below).
//  - SPEED: a request parameter, not text. On the character-billed profile
//    (onyx / tts-1) the pre-call reservation depends only on the input text
//    (paidApproval.ttsReservationMicros), so a faster speed costs nothing
//    more and the bound is unchanged. On an audio-token-billed profile a
//    faster speed would produce FEWER output tokens, but that profile is
//    refused for paid use anyway (tts-cost-bound-unenforceable).
//  - INSTRUCTIONS (directed tone, emphasis, warmth): only instruction-capable
//    profiles accept them (marin / gpt-4o-mini-tts). That profile has no
//    enforceable pre-call bound, so it stays BLOCKED for paid use. When it is
//    unblocked by a documented ceiling (paidApproval.ttsClipBoundUsd), Live
//    sends the conversational instructions below, never the documentary
//    narration ones.

// 1.0 is the provider's normal rate. The narrator's 0.93 made every Live
// answer about 7% longer to hear. Range accepted by the speech endpoint is
// 0.25-4.0; we keep Live inside a natural conversational band.
export const LIVE_SPEECH_SPEED=1.0;
export const LIVE_SPEED_RANGE=Object.freeze({min:0.9,max:1.15});

// For instruction-capable voices only (currently blocked for paid use).
// Delivery direction only: it adds no content, persona claim or feeling. The
// role boundary (AI teaching tool, not a person or counselor) is unchanged.
export const LIVE_DELIVERY_INSTRUCTIONS=[
 'Speak as a patient, attentive Bible teacher talking with one learner, not as a narrator reading aloud.',
 'Use a natural conversational pace with light, varied intonation.',
 'Stress the key word of each sentence, pause briefly before quoted Scripture, and read KJV words clearly and reverently.',
 'Let questions rise naturally at the end. Keep the tone warm and steady; no theatrical drama, sing-song or exaggerated emotion.',
 'Clear American English.',
].join(' ');

export const LIVE_DELIVERY=Object.freeze({
 version:'jeremiah-live-conversational-v1',
 speed:LIVE_SPEECH_SPEED,
 instructions:LIVE_DELIVERY_INSTRUCTIONS,
});

// The exact speech request body for one authorized clip. `profile` is a
// paidApproval TTS profile; `text` is the authorized text, passed through
// unchanged.
export function liveSpeechBody({profile,voice,text,delivery=LIVE_DELIVERY}){
 const speed=delivery.speed;
 if(!(Number.isFinite(speed)&&speed>=LIVE_SPEED_RANGE.min&&speed<=LIVE_SPEED_RANGE.max))throw Object.assign(new Error('live_speed_out_of_range'),{code:'tts_text'});
 return {model:profile.model,voice,input:text,...(profile.instructions?{instructions:delivery.instructions}:{}),speed,response_format:'mp3'};
}

// Planning arithmetic only (labelled 'estimate' wherever it is shown): how
// long a clip of `text` takes to HEAR at a given speed. The rate is the
// project's existing planning figure (scripts/generate-practice-clips.mjs:
// "about 15 characters per second of speech at speed 0.93"), scaled to 1.0.
// Not a measurement of any provider voice.
export const ASSUMED_CHARS_PER_SECOND_AT_1X=15/0.93;
export const estimatedListenSeconds=(text,speed=LIVE_SPEECH_SPEED)=>Math.round(String(text).length/(ASSUMED_CHARS_PER_SECOND_AT_1X*speed)*10)/10;
