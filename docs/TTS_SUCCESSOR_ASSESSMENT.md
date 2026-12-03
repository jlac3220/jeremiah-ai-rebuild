# TTS successor assessment: gpt-4o-mini-tts shuts down Jan 6 2027

Requested in #81 (comment 7384854055). This is assessment only. No production change, no paid call, no activation.

## Evidence status

The facts below come from the documentation links ChatGPT cited in 7384854055. **I could not open developers.openai.com from this sandbox**, because the host is outside its network allowlist. They are therefore **unverified by Claude** and must be checked before any decision:

- Marin is supported on `gpt-4o-mini-tts`.
- `gpt-4o-mini-tts` shuts down on **2027-01-06**, with migration recommended to `gpt-realtime-2.1-mini`.
- TTS costs $0.60 per million text-input tokens and $12 per million audio-output tokens.
- `gpt-4o-mini-transcribe` is estimated at about $0.003 per minute.

None of this is live validation.

## Where Jeremiah uses `gpt-4o-mini-tts` today

The references below are to the #99/#100 stack.

| Use | Path | How audio is produced | Exposure to the shutdown |
|---|---|---|---|
| Narration | `app/server/narrationHandler.mjs` | `/v1/audio/speech`, voice `ash`, speed 0.93. Each MP3 is **cached** under a sha256 of `[version, model, voice, speed, instructions, text]`, on local disk and in private Vercel Blob. | Clips already cached **keep playing**. **New or changed text** cannot be voiced after the shutdown, and the cache key includes the model name, so changing model or voice re-renders everything. |
| Practice | `app/scripts/generate-practice-clips.mjs`, `app/public/practice-audio/manifest.json` | 116 **pre-rendered, committed** MP3 clips with a sha256 manifest, narrator `ash` (`jeremiah-ash-v1`). | **None for existing clips.** They are static files. Only new Practice content needs a working TTS backend. |
| Live voice preview | `prototypes/jeremiah-live/voice/voiceAdapters.mjs` `createSpeaker` (#99) | Live TTS of **authorized text only**, in Marin, streamed after the authorization is redeemed. | Stops working on 2027-01-06. Preview-only, NOT ACTIVE. |

## Can a realtime model satisfy "authorized-text-only" speech?

`/v1/audio/speech` is a **text-to-speech** call: the `input` string is what gets spoken. A realtime model is a **generative speech model**: it is *asked* to read text aloud, but nothing in the API makes the audio a guaranteed rendering of that text. It can:

- paraphrase;
- add words ("Sure, here it is");
- skip words;
- answer content embedded in the text instead of reading it.

For Jeremiah that is a **doctrinal and safety problem**, not a quality one. Every spoken sentence must be the exact approved wording: KJV quotations, the #96 safety scripts, and owner-approved captions.

**Conclusion:** the successor must not be used the way TTS is used today. It is acceptable only behind a **verbatim-verification gate**:

1. Send only approved text, with instructions that say "read verbatim, add nothing". Disable tools and set a minimal token limit.
2. Collect the output audio **and** the model's own output-audio transcript.
3. Before any byte reaches the listener, compare the normalized transcript with the authorized text: case, punctuation and whitespace are normalized, and KJV archaic spellings are kept.
4. Release the audio only if they match exactly. Otherwise show captions only, log `tts_verbatim_mismatch`, and never retry with a different voice or model.
5. The output transcript is the model's own report, so also run an **independent STT pass** (transcribe, then compare) on cached and pre-rendered assets before they are committed.

**The cost of this gate: no true streaming for live audio.** The comparison needs the whole utterance first, so audio is buffered per sentence. Sentence-level chunking keeps the latency moderate. #99's current streaming design of authorized audio stays valid only for a true TTS endpoint.

## Migration implications

1. **Practice.** There is no forced action. The committed clips outlive the model. If the owner wants Practice in **Marin**, to match Live (it is `ash` today), that re-render must happen **before 2027-01-06** on `gpt-4o-mini-tts`. It needs owner approval for the voice change and a small paid budget. Clip count and characters are in the manifest, and the cost estimate is in `generate-practice-clips.mjs`.
2. **Narration.** Before the shutdown, **pre-render and freeze** every narration string the shipped app can request. Make that list a manifest like Practice's. After the shutdown, a cache miss must degrade to captions, not to an error. An add-on that preserves today's behaviour: `narrationHandler` treats a provider "model not found" response as `narration_unavailable`. That change is small and not yet made.
3. **Live preview.** Any paid-approval expiry in `voice/paidApproval.mjs` must be **≤ 2027-01-06T00:00Z** while the model is `gpt-4o-mini-tts`. I recommend adding a hard check that refuses an approval expiring after the model's shutdown date. That is a small follow-up and not yet made.
4. **Voice continuity.** The voice name may be the same on the successor, but the timbre and prosody may differ. Owner listening approval is needed again. The cache-key versioning (`NARRATOR.version`) already handles this: bump it and the old clips stay valid under their old keys.

## Recommendation

**Do both, in order:**

- **Now: a short-lived trial on `gpt-4o-mini-tts`.** The #99 design is already built for it. Its approval window ends no later than 2027-01-06, inside the single $3 cap. It is the only way to learn whether voice Jeremiah is worth pursuing before investing in a successor.
- **In parallel, build only a future-proof adapter seam.** `createSpeaker` already isolates the provider. Define the contract as `speak(authorizedText) → {audio, verified: true} | {captionsOnly, reason}`, with the verbatim gate as a **required** stage for any generative backend. Build the successor implementation as a **dormant, offline-tested adapter**, the same pattern as the streaming-STT adapter, once its docs and prices are verified. Do not wire it in until the owner decides on model and price.
- **Before Dec 2026 ends:** freeze the narration manifest and decide whether to re-voice Practice in Marin, both while `gpt-4o-mini-tts` still works.
- **Also evaluate, as an owner decision:** a non-generative TTS provider. A true text-to-speech API removes the verbatim gate and keeps streaming. That needs a separate provider and data-handling review.

## Owner decisions needed

1. Re-voice Practice and narration in Marin before 2027-01-06? This needs a small paid budget, estimated from the manifest.
2. Approve building the dormant successor adapter with the verbatim gate, after the docs and prices are verified with sources the owner accepts.
3. Allow evaluation of a non-generative TTS provider as an alternative?
