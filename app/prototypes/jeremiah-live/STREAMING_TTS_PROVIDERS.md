# True-streaming TTS providers: evaluation (documentation only)

Assignment #81 7385780623, item 1. No live calls, no accounts created, no paid use. Builds on `docs/TTS_SUCCESSOR_ASSESSMENT.md` (#101).

## How the evidence was gathered, and how far to trust it

- `developers.openai.com` and `platform.openai.com` were **unreachable** from the build sandbox (DNS blocked). Vendor pages could not be opened directly either; only **search-result summaries of official vendor URLs** were available.
- So **nothing below is VERIFIED** in the strict sense (page read in full by Claude). Tags:
  - **DOC-SNIPPET**: from a search summary of the named official page. Probably right; re-check on the page before any decision.
  - **UNVERIFIED**: third-party source, conflicting sources, or memory.
- Prices change. Every price must be re-read on the vendor's pricing page on the approval date, exactly as `paidApproval.mjs` already requires for OpenAI.

## The requirement that decides everything

Jeremiah may speak **only exact authorized text**: KJV quotations, the owner-reviewed safety scripts, and teacher answers the #96 authorizer approved. So the engine must be a **deterministic text-to-speech renderer of its input**, not a generative speech model that is *asked* to read text. Generative voices (OpenAI `gpt-realtime-*`, LLM-based "expressive" voices) need the verbatim gate from the assessment, which buffers per sentence and so cannot truly stream.

## OpenAI facts that frame the decision

| Claim | Status | Source |
|---|---|---|
| `gpt-4o-mini-tts`, `tts-1` and `tts-1-hd` all shut down **2027-01-06** (notice dated 2026-10-01) | DOC-SNIPPET; one forum thread disagreed, so check the live page | developers.openai.com/api/docs/deprecations |
| Recommended replacement `gpt-realtime-2.1-mini` **is not supported on `/v1/audio/speech`** | DOC-SNIPPET | developers.openai.com/api/docs/guides/text-to-speech |
| **No non-deprecated OpenAI model remains on `/v1/audio/speech`** | DOC-SNIPPET (nothing found) | same |
| Marin and Cedar supported on `/v1/audio/speech`; input max 4096 chars | DOC-SNIPPET | TTS guide, createSpeech reference |
| `gpt-4o-mini-tts`: $0.60 / 1M text-input tokens, $12 / 1M audio-output tokens; model page says "Deprecated" | DOC-SNIPPET | developers.openai.com/api/docs/models/gpt-4o-mini-tts |

**Consequence:** after 2027-01-06 OpenAI offers no deterministic TTS. Marin is reachable only through a generative model behind the verbatim gate. The Marin voice cannot be moved to another provider; "Marin-like" means choosing a similar warm US voice and getting the owner's listening approval again.

## Providers

Price is per 1 million characters. A Jeremiah answer is at most 900 characters (`VOICE_BOUNDS.ttsMaxChars`).

| Provider | Streaming | Deterministic TTS? | Pronunciation control (KJV: LORD, thee, shalt) | List price | Privacy default | Formats for iPhone Safari | Version pinning |
|---|---|---|---|---|---|---|---|
| **Azure AI Speech**, standard neural voices | Audio streams out over the SDK/REST. Text-input streaming (WebSocket v2, SDK only) **drops SSML** (DOC-SNIPPET) | Yes. HD "Dragon" voices are LLM-based: avoid them (DOC-SNIPPET) | **Strongest**: full SSML, `<phoneme>`, custom lexicon (DOC-SNIPPET) | ~$15–16 neural (UNVERIFIED; official page did not render) | **Best found**: prebuilt-voice real-time synthesis text and audio not retained (DOC-SNIPPET) | MP3, Opus and PCM (UNVERIFIED) | Stable voice names; no policy found |
| **Google Cloud TTS**, Chirp 3: HD | Bidirectional streaming, **Chirp 3 HD only** (DOC-SNIPPET) | Yes | No SSML, no rate or pitch; `custom_pronunciations` in IPA / X-SAMPA, also in streaming (DOC-SNIPPET) | $30 after 1M free/month (DOC-SNIPPET; console listings conflict) | "Does not log customer TTS text or audio" (DOC-SNIPPET); training statement not found | Streaming: PCM, A-law, µ-law, OGG_OPUS only, **no MP3** (DOC-SNIPPET) | Stable voice names; no policy found |
| **Amazon Polly**, Generative | `StartSpeechSynthesisStream`, bidirectional HTTP/2, generative engine only, SDK only (DOC-SNIPPET) | Yes. "Generative" is the engine name, not an LLM that rewrites text (UNVERIFIED) | SSML subset and lexicons (DOC-SNIPPET) | Generative $30, Neural $16 (DOC-SNIPPET) | **Sources conflict**: FAQ says inputs may be used to improve the service unless the AWS AI-services opt-out policy is applied (DOC-SNIPPET) | MP3, PCM (UNVERIFIED for streaming) | Not found |
| **ElevenLabs**, Flash v2.5, Turbo, Multilingual v2 | HTTP stream and a WebSocket that accepts text as it arrives; ~75–100 ms vendor latency claim (DOC-SNIPPET) | Flash, Turbo and Multilingual v2: yes. v3 and v4 are "expressive" with no determinism statement: avoid them (DOC-SNIPPET) | Pronunciation dictionaries (alias, phoneme with SSML parsing) (DOC-SNIPPET) | Flash/Turbo $40, Multilingual v2 $80 (DOC-SNIPPET; an older snapshot shows $50 / $100) | **Weak by default**: non-enterprise data used for training unless the toggle is off; history kept; zero retention is Enterprise only (DOC-SNIPPET) | MP3, PCM, Opus (DOC-SNIPPET) | Explicit `model_id`; no formal policy found |
| **Cartesia** Sonic 3 | WebSocket contexts with streamed text input; vendor latency claims 40–190 ms (DOC-SNIPPET) | Yes | Pronunciation dictionary, one per request (DOC-SNIPPET); SSML not found | Credits (1 per character); $ per 1M at scale not found | Zero retention Enterprise only; default training stance not found | Not confirmed | **Best found**: dated snapshots (e.g. `sonic-3-2025-10-27`) and a version header (DOC-SNIPPET) |
| **Deepgram** Aura-2 | WebSocket and REST; "sub-200 ms" vendor claim (DOC-SNIPPET) | Yes | Not researched; probably no SSML (UNVERIFIED) | $30 pay-as-you-go (DOC-SNIPPET) | **Weak by default**: joins the model-improvement program and is retained unless `mip_opt_out=true` (DOC-SNIPPET) | MP3, linear16 (DOC-SNIPPET) | Voice and model fixed in the ID; no policy found |

### iPhone Safari playback

The current client plays streamed **MP3** chunks (`voiceRouteHandler` NDJSON). A provider that streams MP3 drops in. PCM needs a Web Audio player, and Web Audio is silenced by the iPhone's silent switch where an `<audio>` element is not (UNVERIFIED; needs a device check). OGG/Opus support on iOS Safari is recent and version-dependent (UNVERIFIED). Google's streaming API has no MP3, so it needs the PCM path.

### What streaming would actually save

Jeremiah's speech is mostly **fixed or pre-authorized**: the scripts, KJV verses and lesson narration. That audio should be **pre-rendered and cached**, which needs no streaming at all. True streaming only matters for **teacher answers**, which are at most about 60 words and are authorized as a whole sentence block before any audio is made (#96). So input-text streaming (WebSocket text-in) brings little: the text is complete before synthesis starts. What matters is **time to first audio byte** on a complete short text, and every candidate claims under 200 ms there (vendor claims, unmeasured).

## Recommendation

1. **Shortlist two deterministic providers for an owner-approved, unpaid or free-tier listening comparison**, after the privacy terms are confirmed on the actual pages:
   - **Azure standard neural** (best default privacy and pronunciation control; send complete sentences with SSML, stream audio out). First choice for a teaching tool for adults today and minors later.
   - **Google Chirp 3 HD** (no logging; natural voices; needs the PCM player).
   ElevenLabs and Deepgram can sound excellent but **train or retain by default**. They are acceptable only with the opt-outs applied and confirmed in writing; ElevenLabs zero retention needs Enterprise.
2. **Keep the speaker seam provider-neutral.** `createSpeaker` already receives only authorized text from the speech channel's sink. A second implementation needs only the same contract: `speak({text,onFirstBytes,onChunk}) → mp3 Buffer`, with the same voice-rejection stop and no substitution. No generative engine is allowed without the verbatim gate.
3. **Do not adopt a provider before**: a data-handling review (retention, training, region, DPA), an owner listening test against Marin, a written pronunciation check of the KJV vocabulary list (`TRANSCRIBE_VOCABULARY` words plus LORD/Lord), and verified prices recorded with evidence in a committed approval.

## Owner decisions

1. Approve a free-tier **listening comparison** (no learner data, fixed KJV and script text only) of Azure neural and Google Chirp 3 HD against today's Marin? It needs new provider accounts, which this assignment does not create.
2. Is a "Marin-like" voice from another provider acceptable, given that Marin itself will only exist behind a generative model after 2027-01-06?
3. Which privacy floor is required: no retention and no training by default (Azure, Google), or opt-out acceptable (Polly, ElevenLabs, Deepgram)?
