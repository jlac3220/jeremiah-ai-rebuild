# Streaming speech recognition: dormant integration plan

Assignment #81 7385780623, item 2. Code: `voice/streamingSttIntegration.mjs` on top of the #99 adapter `voice/streamingTranscription.mjs`. Tests: `test-streaming-stt.mjs` (offline, mocked; `npm run test:live-stt`).

**Status: DORMANT.** No route, page or handler imports the integration layer; two tests check that. The committed `STREAMING_STT_APPROVAL.approved` is `false`, so no provider session can be opened whatever the environment says.

## What it guarantees

| Requirement | How |
|---|---|
| **Final transcript only, through the full safety gate** | `createFinalTranscriptTurn` takes only the *completed* transcript the browser posts. It checks shape only (string, no control characters, 1–2000 chars), then runs `createVoicePipeline().turn` with the transcript in place of batch STT. The whole #96 authorizer (classify → input moderation → pinned retrieval → teacher → validation → output moderation → single-use authorization) and the speech channel run **unchanged**. Partials never leave the browser. Test: an in-scope question gets the input moderation → teacher → output moderation → TTS order; a harmful one gets a fixed script and the teacher is never called. |
| **Bounded, shared $3 ledger** | `createSharedSttReserve` uses the **same Redis keys and Lua script** as the preview and the benchmark (`VOICE_LEDGER.prefix`), plus the pilot paid budget. Each minted session reserves its worst case (60 s × the approved per-minute price) **before** the request. Failures are not refunded. Test: with $2.998 already spent, a mint is refused with 429 before any request. |
| **No provider session until approved** | `streamingSttBlockers` includes **every** voice paid-approval blocker plus: trusted owner adult US context; the separate opt-in `JEREMIAH_LIVE_STREAMING_STT=owner-approved-streaming-stt`; a committed owner approval with ref, expiry (not later than the voice approval's), a model from the candidate list, a price equal to the env price, pricing and endpoint evidence; hands-free separately approved; the model not retired. All are checked on **every** mint. |
| **Natural hands-free path** | See below. |
| **iPhone compatibility** | See below. Not device-validated. |

## Hands-free design

The search summaries of the provider's transcription guide (#81 7385780623 research, not opened in full) indicate that **transcription sessions with the current models need `turn_detection: null` and do not support server or semantic VAD**. So the provider session is the **same in both modes**: transcription only, no provider VAD. Only the browser's commit trigger differs.

- **Push-to-talk** (default): the browser commits when Talk is released.
- **Hands-free** (separate approval): the browser commits after local silence. `createEndpointer` takes RMS frames from the same microphone stream. It commits once after at least 250 ms of speech followed by 800 ms of quiet; clicks and noise alone never commit. The values are starting points to tune on the owner's iPhone.

`createHandsFreeController` is the turn-taking state machine: `off → listening → thinking → speaking → listening | paused`.
- The microphone is **live only while `listening`**. It is muted while Jeremiah thinks and speaks. There is no barge-in, so Jeremiah's own voice is never transcribed.
- It **pauses** (a tap resumes it):
  - after any **safety** or **safety-continue** decision, so the learner chooses when to continue (#96 rule);
  - after 8 s of silence;
  - after 4 automatic resumes;
  - at the 60 s session limit;
  - on any error.
- `start` and `resume` require a user gesture.

## iPhone (Safari) plan, needs device evidence

1. Acquire **one** `getUserMedia` stream inside the Start tap, with `echoCancellation`, `noiseSuppression` and `autoGainControl`. Keep it for the session and toggle `track.enabled` between turns, so there is no repeated permission prompt and no audio-route switch.
2. Connect to the provider over **WebRTC** with the minted client secret. Safari supports WebRTC, and this avoids an AudioWorklet PCM encoder.
3. Play Jeremiah through the existing `<audio>` element unlocked by the same tap. The silent switch mutes Web Audio but not `<audio>` (UNVERIFIED; check on the device).
4. On `visibilitychange` to hidden, the phone locking, or a call: stop the session, and the controller goes to `paused`. A new session needs a tap and a new mint, which reserves again.
5. Fall back to push-to-talk with the existing batch upload if WebRTC or the mint fails. Never fall back to device speech recognition for the Live preview.

## Still unverified (blocks wiring)

- The exact endpoint, session body and event names (`streamingTranscription.mjs` header).
- **Model:** search summaries show the guide's example model as `gpt-live-transcribe`, and label `gpt-4o-mini-transcribe` "Deprecated" with token pricing ($1.25 / 1M input, $5 / 1M output). The ~$0.003/min figure was not found. The candidate list in `streamingTranscription.mjs` may need `gpt-live-transcribe` and a per-minute or token-based reservation. That is a reviewed change to #99's adapter, so it is not made here.
- Billing unit for streamed transcription (per minute or per token). The reservation currently assumes per minute.

## Wiring steps (none done)

1. Owner decision: model and verified price, with evidence links → commit `STREAMING_STT_APPROVAL`.
2. Update the adapter's candidate models and event names from the docs (reviewed commit).
3. Add `action=stt-session` (mint) and `action=turn-text` (final transcript) to `voiceRouteHandler`, behind the same gate → owner → readiness order. Add a Codex safety review of that slice.
4. Client: WebRTC transcription session, endpointer and controller, plus the push-to-talk fallback.
5. Owner iPhone and desktop test inside the $3 cap.
