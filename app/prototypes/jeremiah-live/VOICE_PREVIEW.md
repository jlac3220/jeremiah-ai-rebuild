# Jeremiah Live: owner-only voice preview (controlled speech path)

Assignment #81 7383683310 (owner approval relayed by ChatGPT). Builds on #96's learner-safety gate and does not change any of its rules. The latency benchmark (#81 7383626537) is separate work. This slice emits the same stage names so that benchmark can measure it.

**Activation status: NOT ACTIVE.** The route is deployed with this branch's preview but answers **404** until the owner opts in. Even after opt-in it refuses every session until both locks below are cleared by reviewed commits. No paid call has been made.

## What a turn does

```
hold Talk → MP4 recording (≤15 s) → POST /api/jeremiah/live-voice?action=turn
  server: verify gate · owner · signed session token · MP4 duration (from the container)
  whisper-1 transcript
  → #96 turn authorizer, unchanged: classify → restrictive input moderation → pinned retrieval (OG.1.1.18, adult)
     → teacher (selected evidence only, strict JSON) → deterministic validation → output moderation → single-use authorization
  → #96 speech channel → sink → Ash TTS (gpt-4o-mini-tts, narrator settings) of EXACTLY the approved text
  ← approved captions + MP3 + stage timings + new signed token
browser: plays only the current turn's audio; Talk = barge-in (stops audio, a talked-over answer is discarded)
```

- **No direct generative audio.** TTS can only be called from inside the speech channel's sink. A test asserts that TTS input is always a fixed script or a validated answer.
- **Fixed scripts:** redirect, safety referral, identity notice. Their audio is cached per warm server instance, so they play with no TTS wait.
- **TTS failure:** the approved text still arrives as captions, with no audio, so a safety referral is never lost.
- **Stateless and nothing retained.** Between turns the authorizer's state (turn counter, trusted history, safety mode) travels in an HMAC-signed token (`PILOT_SESSION_SECRET`) held in page memory.
  - Disclosure text is never in that state and is never echoed back.
  - Audio is held in memory for one request only.
  - Logs carry stage, status, decision and timings only.
- **Owner only, adult only.** The audience is pinned to adult by the server. Nothing is published for minors.

## Locks: every one must open, in this order

| Lock | Where | Shipped state |
|---|---|---|
| Preview gate: `JEREMIAH_LIVE_VOICE_PREVIEW=owner-approved-voice-preview`. Requires a Vercel **preview** of the configured branch; never production, never `pilot.jeremiah.app`, never with `PILOT_RELEASE_APPROVED=true`. Also requires a budget and an attempt cap. | `voice/voicePreviewGate.mjs` | off → 404 |
| Owner: Basic owner credentials, the owner `verify` session, or (opt-in) the isolated-preview check, which relies on the owner's Vercel deployment protection | `server/liveVoiceHandler.mjs` | — |
| Shared pilot service gate: same-origin, signed sessions, rate limits, and the paid daily/monthly budget | `withPilotService` | unchanged |
| **Scripts reviewed by the owner** | `safety/scripts.mjs` `SCRIPT_REVIEW` | **false** |
| **Independent safety acceptance (Codex)** | `voice/acceptance.mjs`, a committed record, not an env var | **false** |
| Key, teacher model, verified price for every paid stage, signing secret | `configBlockers` | — |
| Every provider attempt reserves a verified upper bound against the cumulative trial ledger and the pilot paid budget | `voice/voiceLedger.mjs` | — |

## Exact settings the owner would set (Vercel → Preview environment, scoped to branch `claude/live-voice-preview` only)

None of these is set by this PR.

| Variable | Value |
|---|---|
| `JEREMIAH_LIVE_VOICE_PREVIEW` | `owner-approved-voice-preview` |
| `JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH` | `claude/live-voice-preview` |
| `JEREMIAH_LIVE_VOICE_BUDGET_CENTS` | `500` (proposed $5.00; code ceiling $10.00) |
| `JEREMIAH_LIVE_VOICE_MAX_ATTEMPTS` | `600` (code ceiling 1500) |
| `JEREMIAH_LIVE_VOICE_PREVIEW_NO_LOGIN` | `true` only if the owner wants no password on this protected preview; otherwise omit and use owner Basic auth |
| `PILOT_MODEL_PRICING_JSON` | Must contain verified entries: `whisper-1.transcriptionUsdPerMinute`, `gpt-4o-mini-tts.maxAuthoredClipUsd`, and `<JEREMIAH_OPENAI_MODEL_FAST>.inputUsdPerMillion` / `outputUsdPerMillion`. Practice, narration and Ask Jeremiah already use these keys. |

The following are reused as already configured for previews:

- `OPENAI_API_KEY`
- `JEREMIAH_OPENAI_MODEL_FAST` (the teacher)
- `PILOT_SESSION_SECRET`
- `PILOT_ACCESS_MODE=verify`
- Upstash/KV Redis

## Proposed bounded live test (needs owner approval)

**Reservation per teaching turn.** The ledger reserves the conservative upper bound below for each turn; real spend is lower.

| Stage | Reserved per attempt |
|---|---|
| Transcription | 16 s × the per-minute price (at $0.006/min: $0.0016) |
| Moderation | $0. The endpoint is documented as free; each call still counts as an attempt. |
| Teacher | (request bytes + 2048) × input price + 300 × output price. About 6k tokens upper bound, so under $0.002 for a "mini"-class model. |
| TTS | `maxAuthoredClipUsd` per clip (for example $0.05) |

**Counts.**
- About 0.054 is reserved per teaching turn at those example prices.
- A cached fixed script costs only the transcription.
- About 5 attempts per teaching turn.

**Proposed trial.**
- **Cap:** $5.00 and 600 attempts in the trial ledger. Both are cumulative and never reset.
- **Size:** about 80–100 turns. That covers about 30 short Shema questions, 20 complex in-scope questions, 15 redirects (including repeated attempts), 10 interruptions, and adult synthetic safety prompts.
- **Expected real spend:** well under the cap, because reservations over-count.
- **Pilot budget:** spend also counts against the existing pilot paid daily/monthly budget.

## Latency: what is measured now and what isn't

- **Measured (mock providers, server overhead only):** with instant providers, our pipeline adds p50 ≈ 0.8 ms and p95 ≈ 1.6 ms for teaching turns, and ≈ 0.2 ms for redirects (`npm run test:live-voice`). This is our code, not provider latency.
- **Real numbers:**
  - The preview screen records the end of speech (Talk released) to the first `playing` event on the browser's monotonic clock, and shows p50/p90/p95.
  - The server returns per-stage offsets (`transcriptFinal`, `inputModerationEnd`, `retrievalEnd`, `teacherEnd`, `outputModerationEnd`, `authorized`, `ttsRequest`, `ttsFirstBytes`, `ttsComplete`, `responseReady`).
  - **No real-provider number exists yet**, because no paid call has been made.
- **Honest expectation:** this first version is fully sequential and returns the whole clip in one response, so teaching turns will probably miss the p50 ≤ 1.5 s goal. Redirects and safety lines served from the script cache should be close to transcription time plus network.
- **Optimizations that keep pre-playback authorization intact** (not built; each needs a decision):
  1. **Stream TTS to the browser** as soon as the first bytes arrive, instead of returning the whole clip in JSON. No safety change.
  2. **Pre-render the fixed scripts** once to durable storage, so even a cold instance plays them instantly. This costs about 12 TTS clips, once.
  3. **Speculative TTS** in parallel with output moderation. Audio is generated before approval but is **never sent or played** unless the authorization is minted. It saves one moderation round-trip; the cost of a denied answer is wasted TTS.
  4. **Faster or streaming transcription** (`gpt-4o-mini-transcribe` or streaming STT). This needs a new pricing entry and owner approval of the model.
  5. **Split long answers by sentence**, with each sentence authorized as part of the one approved text and played as soon as it is synthesized.

## Before any paid call or opening the route

1. The owner reviews the exact script wording and locale (988 and 911 are US-only). That is a commit setting `SCRIPT_REVIEW`.
2. Codex completes an independent safety acceptance of #96 plus this slice. That is a commit setting `voice/acceptance.mjs`, naming the reviewer and the evidence.
3. The owner approves the trial budget above and sets the preview-scoped variables.
4. Then: open `<preview URL>/#live-voice`, check the "not available" list is empty, and run the bounded test.

The pilot, production, Ask Jeremiah, Practice and Classroom are unchanged.
