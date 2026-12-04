# Live Jeremiah: conversational delivery (#125)

**Assignment:** #81 7423297397 (ChatGPT Work), for #125. Owner direction: #122 7417571754.
**Baseline:** `29d7c74`, the integrated Live preview head.
**Status:** offline only. No paid call, no audio produced, no settings, merge or production change. The active previews are unchanged.

## Evidence kinds

This report uses three kinds of evidence, and every claim says which kind it is.

| Kind | What it is | Exists? |
|---|---|---|
| **Offline test** | Real code, mocked providers (`npm run test:live-conversation`, 11 checks) | Yes |
| **Scripted simulation** | `npm run demo:live-conversation` → `demo/CONVERSATION_DEMO.md`. Fixed learner transcripts and scripted teacher answers run through the real pipeline, authorizer, validator, speech channel, delivery profile and speech reservation. Listening times are estimates. | Yes |
| **User-audible evidence** | Someone listening to real synthesized speech on a device | **None.** This needs the owner's private trial. |

## What was wrong at the baseline (found by reading the code)

1. **Live borrowed the lesson narrator's settings** (`server/narrationHandler.mjs` `NARRATOR`):
   - `speed: 0.93` on every Live answer, so each one took about 7% longer to hear than normal speed;
   - for instruction-capable voices, "deep, resonant, unhurried documentary narration" instructions. That is a recorded-lesson style, not a conversation.
2. **The trial voice can't take tone direction.** `onyx` on `tts-1` is the only profile with an enforceable pre-call cost bound, but `tts-1` accepts no `instructions`. On it, inflection comes only from the words and punctuation of the approved text.
3. **Interrupting Jeremiah broke the next question.** "Wait, what does echad mean?", "Sorry, what does that mean?" and "Hold on, why is that?" were all redirected. The opener word counted as an unknown subject, so retrieval found nothing. The scripted demo found this; it is fixed below.
4. **The opening is functional, not warm:** "I’m Jeremiah, an AI teaching tool. I only teach from the approved lessons, and I’m not a person, a counselor or an emergency service." Its wording is bound to the owner approval by `wordingSha256`.

## What this draft changes

| Change | Where | Effect on safety and spend |
|---|---|---|
| **Live delivery profile:** speed `1.0` instead of `0.93`; conversational instructions replace the narrator's for instruction-capable voices | `voice/liveDelivery.mjs`, used by `createSpeaker` | TTS input is still exactly the authorized text. On `tts-1` the reservation depends only on the text, so cost and bound are unchanged (tested). Lesson narration, Practice clips and the narration freeze manifest still use `NARRATOR`, unchanged. |
| **Spoken-language teacher guidance:** everyday words, contractions, one-breath sentences, no stock openers, gentle plain correction, a follow-up question that follows from what the learner said | `TEACHER_INSTRUCTIONS` | Validation, the 60-word limit, exact-KJV quoting and the role boundary ("not a person, counselor, pastor or friend") are unchanged. |
| **Interruption openers** (`wait sorry hold hang pardon excuse hmm hmmm oops whoa`) treated as spoken discourse | `safety/approvedCorpus.mjs` `DISCOURSE` | They never establish relevance; they only stop counting as a second subject. "Sorry, who won the World Series?", "Wait, how did God create the world?" and a bare "Sorry, what does that mean?" with no prior answer are still redirected (tested). The #124 suite still passes 11/11 (44/44 supported, 38/38 safeguards). |
| **Draft warm opening:** three candidates | `voice/openingDraft.mjs` | **Not wired in.** The approved script hash is unchanged (tested). Each candidate keeps AI identity, "not a person, a counselor or an emergency service" and "only from the approved lessons" before any question, with no simulated feeling. Adopting one changes `wordingSha256` and needs the owner's approval of the exact wording plus independent review. |

## Draft opening for owner review

- **warm-a (recommended):** "Hello, I’m Jeremiah, an AI teaching tool. I’m not a person, a counselor or an emergency service, and I teach only from the approved lessons. What would you like to understand better today?"
- **warm-b:** "Hi, I’m Jeremiah. I’m an AI teaching tool, not a person, a counselor or an emergency service. I teach only from the approved lessons, so let’s learn together. Where would you like to start?"
- **warm-c:** "Hello, I’m Jeremiah, an AI teaching tool. I teach only from the approved lessons, and I’m not a person, a counselor or an emergency service. Today we can look at the Shema, Israel’s great confession that God is one. What would you like to ask first?"

"I’m glad you’re here" and similar lines were left out on purpose. The role boundary (#70 7382869294) forbids simulated feeling and companionship.

## Expressive inflection and quicker playback: evaluation

| Option | Verdict | Why |
|---|---|---|
| Conversational speed (1.0) on `tts-1` | **Implemented** | Estimated about 7% shorter listening; cost-neutral under the character bound. The estimate uses the project's 15 chars/s at 0.93 planning figure. |
| Spoken-language answers (prosody from the text) | **Implemented** | The only inflection lever on `tts-1`: short sentences, contractions and real questions, which the voice raises at the end. Unmeasured until someone listens. |
| Directed tone: `marin` on `gpt-4o-mini-tts` with instructions | **Blocked (documented)** | This model is billed per audio output token, and the provider documents no output or duration ceiling, so there is no enforceable pre-call bound (`tts-cost-bound-unenforceable`, unchanged). It unblocks only with a documented maximum output tokens or audio tokens per second (`paidApproval.ttsClipBoundUsd`), or a per-request output cap the provider enforces. No estimated cap is used. When it is unblocked, Live already sends the conversational instructions, not the narrator's. |
| `tts-1-hd` (higher fidelity, still billed per character) | **Not implemented** | Enforceable bound, but still no instructions. It would need a verified current price and an owner-approved change to the paid approval's model, and the sandbox cannot verify provider pricing. |
| Synthesize the first sentence separately to start sooner | **Not adopted** | `tts-1` already streams its MP3 as it is generated. Extra requests serialize behind the per-voice speech lock and each one adds its own overhead. Revisit with real-provider timings. |
| Pre-cached fixed scripts (opening, redirect) | **Already present** | Per warm instance (`voicePipeline` `scriptAudio`). |
| iPhone playback of streamed replies | **Out of scope** | Codex's candidate `4ab3dd1` (`codex/jeremiah-iphone-trial`) is the separate functional fix. |

## How to get user-audible evidence (owner private trial)

This should happen after the iPhone playback fix, on a preview built from this draft, using the existing $1 trial approval and `onyx`. The paid approval and voice are unchanged here.

1. Start a conversation. With the current approved script, the opening is unchanged.
2. Ask: "What is the Shema?" → "Why does that matter?" → interrupt mid-answer with "Wait, what does echad mean?" → "Who’s going to win the Super Bowl?" → "Okay. Is the Lord one?"
3. Listen for:
   - pace;
   - emphasis on key words;
   - rising questions;
   - whether follow-ups respond to what was said;
   - recovery after the interruption.
4. Record what you hear. Scripted simulations do not count as this evidence.
