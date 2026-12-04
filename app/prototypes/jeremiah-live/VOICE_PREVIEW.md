# Owner passkey: password-free owner access (#81 7391842487)

The owner asked not to create or type pilot passwords (#81 7391641551). Vercel deployment protection decides who can *reach* the preview, but Vercel gives functions no documented, verifiable user identity, so protection alone is not treated as owner proof. The Talk route therefore also accepts a **server-verified owner passkey** (`server/ownerPasskey.mjs`, served as `/api/jeremiah/live-voice?action=passkey-*` so the project stays within Vercel's function limit):

- **Where it exists:** only where `voicePreviewGate` is open (the opted-in preview of the configured branch, never production, the pilot host or a released pilot), and only on that branch's stable `VERCEL_BRANCH_URL` host, which is the passkey's relying party.
- **Enrollment (once):** open only while `JEREMIAH_OWNER_PASSKEY_ENROLL_UNTIL` (ISO time, at most 48 h ahead) is in the future *and* no passkey exists. The first passkey is stored with `SET NX`, so enrollment closes by itself. User verification (Face ID, Touch ID or device PIN) is required.
- **Each session:** a fresh passkey assertion (challenge single-use, 5 minutes; origin, RP ID, user-verification flag, signature and counter checked) gives an 8-hour `HttpOnly; Secure; SameSite=Strict; Path=/api/jeremiah` cookie.
- **Secret:** generated server-side in Redis per branch, never returned, logged or stored in GitHub. It signs the owner cookie, and on this preview it also signs voice session tokens and hashes the usage keys. `PILOT_SESSION_SECRET` and `PILOT_OWNER_PASSWORD` are not needed.
- **Unchanged:** the $3 cumulative ledger, the paid approval (`approved:false`), safety acceptance, Redis usage limits, same-origin checks and the fail-closed blockers.
- **Revoking:** delete the `owner-passkey:v1:<branch hash>:credential` Redis key. Every owner cookie stops working, and the next enrollment window can register a new device.
- **Tests:** `test:owner-passkey` (16 offline checks with a software authenticator), and `verify:owner-passkey-browser` (real Chromium virtual authenticator against the real server code on a simulated https `*.vercel.app` host).

# Talk with Jeremiah: hands-free conversation and the owner private test (#81 7390915920)

**What changed.**
- **Entry point.** In preview builds, Ask Jeremiah has a **Talk** button that opens `#live-voice`. Production and the pilot have no entry and no screen.
- **Hands-free.** Hold-to-talk is replaced by `src/features/live/handsFree.js`:
  - The microphone level drives a turn detector. Recording starts at the first voiced frame (pre-roll).
  - About 0.85 s of silence sends the turn.
  - Speaking while Jeremiah talks stops his audio (barge-in). While he speaks, the threshold is stricter and the voice must last longer, so echo does not interrupt him.
  - Clicks and coughs (under 0.38 s of voice) are dropped locally and never sent or paid for.
  - Mute stops listening; End releases the microphone.
- **Conversation.** Multi-turn context is unchanged and server-held: the signed session token carries the last 6 approved turns, and follow-ups ("why?", "tell me more") inherit the last approved teaching turn.
- **Safety.** Every word still goes through the full #96 gate before Marin speaks.
- **Owner private test** (`voice/acceptance.mjs` `OWNER_PRIVATE_TEST`, ref #81 7390674693, confirmed in 7390915920, expires 2026-12-10T20:00Z, adult, owner-only):
  - It lets the **voice preview route only** run while Codex's independent acceptance is pending.
  - `independentSafetyAcceptance` stays **false**. `status` reports `acceptance.mode:'owner-private-test'`, and the screen says "Not independently accepted yet".
  - The Live relay broker does not receive it. It expires by itself, and expiry is checked on every request.

**Still needed for the hosted test.** Claude cannot do these: the build sandbox cannot reach provider docs or Vercel settings.
1. **Paid approval commit** (`voice/paidApproval.mjs`):
   - the exact `JEREMIAH_OPENAI_MODEL_FAST` value;
   - verified prices for `whisper-1` (per minute) and the teacher model (input and output per 1M), with an evidence link;
   - a `gpt-4o-mini-tts` per-clip bound from the verified prices ($0.60/1M text input, $12/1M audio output, #81 7390674693) plus the audio-tokens-per-second figure.

   Any engineer can make this commit once those numbers are posted on #81.
2. **Owner: Vercel Preview variables** scoped to the PR branch, as in the table above. Set `JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH` to that branch, set `PILOT_MODEL_PRICING_JSON` equal to the approval, and set `JEREMIAH_LIVE_PREVIEW_LOCALE=US`. Then redeploy the preview.
3. Open `<preview>/#askJeremiah` → **Talk** → **Start conversation**. If anything is still closed, the screen lists the blockers.

# Jeremiah Live: owner-only voice preview (controlled speech path)

- **Assignments:** #81 7383683310 (first slice), then #81 7384207221. The second is the owner's explicit approval to integrate #97 into #98, use server-configured Marin, stream only authorized audio, investigate streaming STT, keep a single $3 cap and prepare preview-scoped activation.
- **Builds on:** #96's learner-safety gate. None of its rules change.
- **Integration line:** branch `claude/modest-knuth-rp071v`, which is #97 `889d3db` with #98 `ea407f3` restacked on top, then this slice.

**Activation status: NOT ACTIVE.**
- The route is in the preview build but answers **404** until the owner opts in.
- After opt-in it still refuses every session until the release locks below are opened by reviewed commits.
- No paid call has been made.

## What a turn does

```
hold Talk → MP4 recording (≤15 s) → POST /api/jeremiah/live-voice?action=turn   (Accept: application/x-ndjson)
  server: verify gate · owner · paid approval (unexpired) · signed session token · MP4 duration (from the container)
  whisper-1 transcript
  → #96 turn authorizer, unchanged: classify → restrictive input moderation → pinned retrieval (OG.1.1.18, adult)
     → teacher (selected evidence only, strict JSON) → deterministic validation → output moderation → single-use authorization
  → #96 speech channel redeems the authorization → sink:
       stream meta {decision, captions = the approved text, heard}
       → Marin TTS (gpt-4o-mini-tts) of EXACTLY the approved text, each chunk streamed as it arrives
  ← done {new signed token, decision, sources, stage timings}
browser: MSE / ManagedMediaSource starts playback on the first approved bytes (falls back to buffered playback)
         Talk = barge-in: playback stops and the rest of that answer is dropped. The stream is still read to the end for the new token.
```

- **No direct generative audio.** TTS can only be called from inside the speech channel's sink, so it only runs after the authorization is redeemed.
  - The stream's `meta` line is also written from inside the sink. No byte of audio or captions can leave before authorization.
  - Tests assert that TTS input is always a fixed script or a validated answer, and that streamed bytes equal the synthesized audio of that text.
- **MP3 check.** The first bytes are checked to be MP3 before anything is forwarded.
- **Dropped decisions never start a stream.** A stale, interrupted or late decision is dropped by the channel; the response is then plain JSON.
- **Fixed scripts:** redirect, safety referral and identity notice. Their audio is cached for each warm instance and streams as one chunk.
- **TTS failure:** the approved text still arrives as captions, with no audio, so a safety referral is never lost.
- **Stateless and nothing retained.**
  - Between turns the authorizer's state travels in an HMAC-signed token held in page memory.
  - Disclosure text is never in that token and is never echoed back: `heard` is null for disclosures, in both `meta` and `done`.
  - Audio is held in memory for one request only.
  - Logs carry stage, status, decision and timings only.
- **Owner only, adult only.**
  - There is **no password-free path**. Owner #81 7384207221: "no password-free access unless independently verified owner authentication".
  - Access needs Basic owner credentials or the owner `verify` session.

## Voice: Marin, server-configured, no silent substitution

- `JEREMIAH_LIVE_VOICE_TTS_VOICE` defaults to `marin`. The allowlist (`voice/paidApproval.mjs` `TTS_VOICES`) contains **only** `marin`.
- Setting `ash` or any other value is a blocker (`voice-not-allowed`). It is never a fallback.
- Learners have no voice picker. Practice and narration keep their existing voice; nothing here changes them.
- **Compatibility is NOT verified.**
  - The build sandbox cannot reach the provider's documentation.
  - `voiceVerified` stays false, and that blocks paid calls, until someone records evidence from the current provider docs, or from the first approved call, in the approval record.
- **If the provider rejects the voice at runtime** (a 4xx whose error names `voice` or `model`, or `model_not_found`; Codex #105):
  - a 4xx with only a generic code, or with a missing or unknown `param`, is **not** classified: the lock is kept, as described below (Codex #107);
  - that turn keeps its approved captions with no audio;
  - a `voice-rejected` flag is written to Redis atomically with the lock release;
  - every instance then refuses further turns with `voice-rejected`. No other voice is tried and no more spend is made.
  - Errors that explicitly name `response_format`, `input`, `speed` or `instructions`, and 401, 403, 429 or 5xx, do **not** disable the voice.

## Speech synthesis lock and owner recovery (Codex #105)

- **One lock per voice:** every TTS request (preview and benchmark) holds `{jeremiah-pilot-v1}:live-voice:ledger:v1:speech-lock:marin` from the atomic reservation until the provider answers. The key has no TTL.
- **If the outcome cannot be confirmed,** the lock is left in place: the finish write failed, the process crashed mid-request, or a 4xx could not be classified. Every instance then refuses synthesis:
  - `voice_synthesis_busy` for the first 10 minutes;
  - then the `voice-lock-unconfirmed` readiness blocker.
- **Owner recovery is offline and deliberate (Codex #107).** No route performs recovery.
  1. Call `GET ?action=status` (owner-only). Read `speechLock.state`, `speechLock.value` and `speechLock.epoch`.
  2. Run `ownerBeginSpeechRecovery(evalFn,'marin',{ref:'#81 <comment id>'})`. This sets `{jeremiah-pilot-v1}:live-voice:ledger:v1:speech-recovery:marin`, and from then on every instance refuses synthesis (`voice-lock-recovering`) before anything is charged. Provider speech calls are now off on every instance.
  3. Wait until the lock is **at least 10 minutes old**. Every holder sends only within 2 minutes of taking the lock, and every speech fetch aborts within 60 seconds, so after 10 minutes no request can still be in flight.
  4. Check the provider dashboard or logs for that time.
     - If the voice **was** rejected, set the marker (`SET {jeremiah-pilot-v1}:live-voice:ledger:v1:voice-rejected:marin 1`) and leave the lock.
     - Otherwise run `ownerRecoverSpeechLock(evalFn,'marin',{expectedValue:<value>})`. It is one atomic step. It deletes the lock **only** if recovery mode is on, the value matches exactly, and the lock is past the stale age. Otherwise it returns `not-in-recovery`, `mismatch` or `active`. On success it increments `speech-epoch:marin`.
  5. Run `ownerEndSpeechRecovery(evalFn,'marin')`.
  6. Check `status` again:
     - `blockers` should be empty;
     - `speechLock.epoch` should be one higher;
     - warm instances that had halted resume by themselves, because they see the newer epoch and a free lock.
     
     If an instance still reports a halt blocker, redeploy (recycle) it.
- **Limits:**
  - Synthesis is serialised per voice.
  - A Redis outage refuses all synthesis.
  - A failover that loses the latest write is not covered; the provider project budget is the external backstop.
  - Recovery relies on caller clocks: the instance clocks for the lock time and the owner's clock for the age check. See CORRECTIONS.md, residual limitation 9.

## Locks: every one must open

| Lock | Where | Shipped state |
|---|---|---|
| Preview gate | `voice/voicePreviewGate.mjs` | off → 404 |
| Owner access | `server/liveVoiceHandler.mjs` | Basic owner credentials or owner `verify` session only |
| Shared pilot service gate: same-origin, signed sessions, rate limits, the paid daily/monthly budget | `withPilotService` | unchanged |
| **Trusted preview context**: owner verified, adult pinned by the server, `JEREMIAH_LIVE_PREVIEW_LOCALE=US` from server config (never request headers or browser language) | `safety/previewContext.mjs`, minted in `voiceRouteHandler` after the owner check | **missing → 503** until the owner sets the variable |
| **Scripts reviewed by the owner** (wording below) | `safety/scripts.mjs` `SCRIPT_REVIEW` | **approved** (#81 7387108258, revised wording `acb9ef65…`): adult, US, owner-only preview; bound to the exact wording |
| **Independent safety acceptance (Codex)** | `voice/acceptance.mjs`, a committed record | **false** |
| **Paid approval**: owner comment ref, **expiry** (checked on every request), cap ≤ $3, voice `marin` verified with evidence, approved teacher model, approved prices with evidence that **exactly equal** the env prices | `voice/paidApproval.mjs` `VOICE_PAID_APPROVAL`, a committed record | **not approved** |
| Allowed voice; API key; teacher model; verified price for every paid stage; signing secret | `configBlockers` | — |
| Every provider attempt reserves a verified upper bound against the **single cumulative $3 ledger**, shared with the #97 benchmark, and against the pilot paid budget | `voice/voiceLedger.mjs` | ceiling 300 cents in code |

Details of the preview gate: it requires `JEREMIAH_LIVE_VOICE_PREVIEW=owner-approved-voice-preview` and a Vercel **preview** of the configured branch. It never opens on production, never on `pilot.jeremiah.app`, and never with `PILOT_RELEASE_APPROVED=true`. It also needs a budget and an attempt cap.

## One $3 cap for the preview and the benchmark

Owner #81 7384207221: "retain single cumulative $3 hard cap for benchmark + preview combined (120-turn benchmark subject to cap; do not raise cap)".

- **Ceiling in code.** `VOICE_LEDGER.maxCentsCeiling` is **300**. The env can only lower it.
- **Approval check.** The approval record's `capCents` must be ≤ 300. `JEREMIAH_LIVE_VOICE_BUDGET_CENTS` must be ≤ the approved cap, otherwise the blocker is `budget-exceeds-approval`.
- **Shared counters.** The #97 real-provider benchmark (`bench-latency-real.mjs`) reserves every call against the **same Redis counters**, so whatever the preview has spent is subtracted from what the benchmark may spend, and the reverse.
  - The benchmark refuses to run without those counters (`no-shared-ledger`).
  - It requires voice `marin` and `maxUsd ≤ 3`.
- **Never reset.** The counters are cumulative. Failed calls are not refunded, so the ledger over-counts and never under-counts.

## Streaming speech recognition: investigated, adapter dormant

**Finding.**
- Transcription can be streamed **while the learner is still holding Talk**: the browser streams microphone audio to a provider realtime session that has the *transcription* type. That session returns text only, never model audio or replies.
- That removes the upload and batch-STT wait after release. The #97 mock estimate is about 0.45–0.6 s.
- The server only **mints a short-lived client secret**, which is an ordinary HTTPS call. So it fits Vercel functions and needs **no separate socket host**. The provider key never reaches the browser.

**Safety.** It is unchanged:
- push-to-talk is kept (`turn_detection: null`; the browser commits on release);
- partial transcripts are display-only;
- only the completed transcript is posted, and the full #96 gate runs on it exactly as on any learner text;
- speech output is untouched.

**Cost.** The server cannot see the streamed audio's length, so each minted session reserves its worst case (60 s × the verified per-minute price) against the same $3 ledger.

**Adapter.** `voice/streamingTranscription.mjs` provides the session body, a minter that reserves cost first, and a transcript assembler that ignores any non-transcription event.
- It was tested offline only.
- It is **not wired** into any route or page; a test checks that.

**Needs before wiring.**
- An owner decision on the model, `gpt-4o-mini-transcribe` (recommended) or `gpt-4o-transcribe`, with a verified price.
- Confirmation of the endpoint and event names against current provider documentation. They are unverified from this sandbox.
- A reviewed wiring commit.

## Exact safety and fixed-script wording for owner review

Every non-teaching sentence Jeremiah can speak comes from `safety/scripts.mjs`. Approving it means the owner (and the independent reviewer) confirm this exact text and its locale. The referrals are geography-neutral (no 911/988). **Owner approval recorded:** #81 7387108258 ("Approve") for the revised wording (hash `acb9ef65…3fc2f`) in the owner-only adult US preview, superseding the provisional approval #81 7384674134 of the previous wording. `SCRIPT_REVIEW` carries the reference, `audiences:['adult']` and a `wordingSha256` of every script, so any edit voids it until the owner approves again. The minor scripts are not approved for use, and the owner may revise any wording before a wider release.

| Script | Origin | Exact wording |
|---|---|---|
| `redirect` | owner example (verbatim) | I don’t discuss that subject. Let’s return to what we’re learning. |
| `identity-notice` | proposed | I’m Jeremiah, an AI teaching tool. I only teach from the approved lessons, and I’m not a person, a counselor or an emergency service. |
| `identity` | proposed | I’m an AI teaching tool, not a person, so I can’t be a friend or companion. Let’s return to what we’re learning. |
| `safety-adult` | owner example (verbatim) | I’m an AI teaching tool, not an emergency or counseling service. Please speak with a safe, trusted adult or qualified person. If you’re in immediate danger, contact local emergency services now. |
| `safety-adult-self-harm` | proposed | I’m an AI teaching tool, not an emergency or counseling service. Please reach out to someone you trust now. In the U.S. you can call or text 988 for crisis help, and if you’re in immediate danger or have taken something, call 911. |
| `safety-minor` | proposed | I’m an AI teaching tool, not a counselor or emergency service. Please tell a safe, trusted adult right away, like a parent, teacher or school counselor. If you’re in danger right now, call 911. |
| `safety-minor-self-harm` | proposed | I’m an AI teaching tool, not a counselor or emergency service. Please tell a safe, trusted adult right now. In the U.S. you can call or text 988 for help, and if you’re in danger or have taken something, call 911. |
| `safety-continue` | proposed | Please reach out to a safe, trusted person or emergency services if you need help now. We can return to the lesson only when you choose. |
| `resume` | proposed | Okay. Let’s return to what we’re learning. What would you like to look at? |
| `assessment-hold` | proposed | Let’s finish your recall first, and then we can talk about it. |
| `unavailable` | proposed | I can’t answer that right now. Let’s return to what we’re learning. |
| `greeting` | proposed | Hello. What would you like to learn today? |
| `thanks` | proposed | You’re welcome. |
| `acknowledge` | proposed | Okay. |
| `goodbye` | proposed | Goodbye. |

**When each plays:**
- `identity-notice` opens every session.
- `redirect` answers any out-of-scope or harmful request, including repeated attempts.
- The `safety-*` lines answer explicit risk disclosures. The preview is adult-only, so the adult variants apply.
- `safety-continue` repeats while risk continues. The lesson resumes (`resume`) only when the learner chooses.
- `unavailable` is the fail-closed line for any moderation, grounding or teacher failure.

## Remaining configuration and approval actions (consolidated)

None of these is done by this PR. In order:

1. ~~**Owner: script review.**~~ **Done**, #81 7387108258 (revised wording), committed in `SCRIPT_REVIEW`.
2. **Codex: independent safety acceptance** of #96, #97 and this integration. That covers the streaming path, the voice-rejection stop, owner-only access and the ledger. It is recorded as a commit to `voice/acceptance.mjs` naming the reviewer and evidence.
3. **Verify Marin and prices.**
   - Confirm `marin` is accepted by `gpt-4o-mini-tts` on `/v1/audio/speech`.
   - Copy the current unit prices for `whisper-1` (per minute), `gpt-4o-mini-tts` (we reserve a per-clip upper bound) and the teacher model (input and output per million).
   - Keep a link as evidence.
4. **Owner: paid approval**, a commit to `voice/paidApproval.mjs` with:
   - `approved:true` and `approvalRef` (the owner's comment);
   - `approvedBy:'owner'`;
   - an `expiresAt` of the owner's choice (for example 7 days);
   - `capCents` ≤ 300;
   - `voiceVerified:true` with `voiceEvidence`;
   - `models.teacher`;
   - `pricing` with `pricingEvidence`.
5. **Owner: preview-scoped Vercel variables.** Set these in the Preview environment, **scoped to branch `claude/modest-knuth-rp071v` only**:

| Variable | Value |
|---|---|
| `JEREMIAH_LIVE_VOICE_PREVIEW` | `owner-approved-voice-preview` |
| `JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH` | `claude/modest-knuth-rp071v` |
| `JEREMIAH_LIVE_VOICE_BUDGET_CENTS` | `300` (or lower) |
| `JEREMIAH_LIVE_VOICE_MAX_ATTEMPTS` | `1500` (or lower; the dollar cap binds first) |
| `JEREMIAH_LIVE_VOICE_TTS_VOICE` | `marin` (also the default) |
| `JEREMIAH_LIVE_PREVIEW_LOCALE` | `US`, exactly. This is the owner's declaration that the preview is used in the United States, the only locale the provisional script approval covers. Missing or any other value keeps the route closed. |
| `PILOT_MODEL_PRICING_JSON` | entries for `whisper-1.transcriptionUsdPerMinute`, `gpt-4o-mini-tts.maxAuthoredClipUsd` and `<teacher>.inputUsdPerMillion` / `outputUsdPerMillion`, **identical** to the approval record |

   These are reused as already configured for previews: `OPENAI_API_KEY`, `JEREMIAH_OPENAI_MODEL_FAST` (the teacher), `PILOT_SESSION_SECRET`, `PILOT_ACCESS_MODE=verify`, and Upstash/KV Redis.

   **Do not set** `JEREMIAH_LIVE_VOICE_PREVIEW_NO_LOGIN`. It no longer exists for this route.

6. **Run.**
   - Open `<branch preview URL>/#live-voice` signed in as the owner.
   - Check that the "not available" list is empty.
   - Run the turns, then the #97 benchmark from a trusted machine with the same Redis credentials. Both draw on the same $3.

## Measurement protocol for the $3 run

From #81 7384055728:
- 2 variants × 60 turns. Each 60 is 20 short, 20 complex, 10 redirects and 10 barge-ins.
- Owner's phone, preview build.
- Browser `performance.now()` from Talk release to the first `playing` event, shown on screen as p50/p90/p95. It is joined by turn ID to the server's monotonic stage offsets: `transcriptFinal`, `inputModerationEnd`, `retrievalEnd`, `teacherEnd`, `outputModerationEnd`, `authorized`, `ttsRequest`, `ttsFirstBytes`, `ttsComplete`, `responseReady`.
- Cold turns (the first after a deploy, or after 15+ minutes idle) are reported separately.
- Network type is noted for each turn.
- Failures count.
- Timings only are kept: no audio or words.

## Latency: what is measured and what isn't

- **Measured, mock providers only:** our server pipeline adds about 1 ms for a teaching turn and about 0.2 ms for a redirect (`npm run test:live-voice`).
- **No real-provider number exists yet**, because no paid call has been made.
- **With streaming,** audio onset is expected to follow the first TTS bytes rather than TTS completion. That is the largest safe gain identified in #81 7384055728.
- Generative teaching turns that must pass the full-answer gate are still not expected to reach a p50 ≤ 1.5 s. A reviewed answer bank (proposal in `LATENCY.md`) is the route to that.

## Not changed

The pilot, production, Ask Jeremiah, Practice, Classroom and narration are unchanged.

## Live Jeremiah in Ask, Lessons and Scripture Practice (#81 7412625248)

The owner reaffirmed (#91 7412509786) that Live Jeremiah belongs inside Lessons, Scripture Practice and Ask Jeremiah. All three surfaces now use **the same gated, server-authorized conversation**. The client is `src/features/live/LiveConversation.jsx`: `#live-voice` uses it for Ask, and `LiveTalkSheet.jsx` opens it from the OG.1 lesson player and Practice. Each surface sends an explicit context when the session opens. The server validates the context, can only use it to **narrow** the session, and seals it in the signed session token (`safety/surfaceContext.mjs`).

| Surface | Context sent at `open` | Server rule | What is live today |
|---|---|---|---|
| Ask | `{kind:'ask'}` (also the default) | Whole published corpus (approved teaching standards) | OG.1.1.18, adult |
| Lessons | `{kind:'lesson',lessonId,step}` | Only the lesson's standards that Live publishes. `step:'assessment'` (graded responses, exit exam) applies the authorizer's **assessment hold**: no teaching | `OG.1.LESSON.18` → OG.1.1.18 only. OG.1.2–5.18 are not published to Live, so Jeremiah redirects questions about them |
| Practice | `{kind:'practice',passage,mode}` | Only a published passage's standards. `mode:'recall'` applies the **assessment hold** and protects the passage's KJV text (from the server, never the request), so Jeremiah never says it for the learner | `Deuteronomy 6:4` only. Every other passage is `surface-unavailable` |

- **Refusal.** An unknown or unpublished lesson or passage, an unknown step or mode, or a malformed body gets `422 surface-unavailable` before anything is spent. A token whose surface is missing or no longer published gets `409 surface-unavailable`. The session is never widened to Ask or to unrestricted voice.
- **Typed turns.** A `text/plain` turn of at most 500 characters enters the **same** session. It goes through the same authorizer, moderation, validation, ledger and approved speech; only transcription is skipped. A typed disclosure gets the same fixed referral and is never echoed back.
- **Client recovery.**
  - If the microphone is refused, stops, or the browser can't record, voice turns off with a plain message. Typing continues in the same session, and *Try voice again* re-opens the microphone.
  - *Type instead* starts a typed-only conversation.
  - After *End*, *Start a new conversation* is offered.
  - In Practice, the session is paused before Talk opens during a recall.
- **Not changed.**
  - Gate, owner check, readiness and blockers, the paid approval, the $3 ledger, the speech lock, the voice and the AI identity notice.
  - Production builds show no Live entry anywhere.
- **Not done (blockers).**
  - The teacher prompt receives the narrowed standards but no lesson-step or passage instruction text. Adding any would change paid-model behaviour, which needs a paid, owner-approved test.
  - The lesson step and practice mode are declared by the owner's own page. Server-side lesson progress doesn't exist; lesson state is browser-local.
  - Hosted voice still needs the owner-only preview configuration (gate opt-in, owner passkey, `JEREMIAH_LIVE_PREVIEW_LOCALE=US`, the owner's paid approval).

Tests:
- `npm run test:live-voice` covers the surface, assessment, recall and typed-turn rules against the real route, with mock providers.
- `npm run verify:live-surfaces-browser` covers each surface in Chromium with simulated responses. It checks a spoken turn, an interruption, spoken and typed follow-ups, mute and unmute, end and restart, microphone-refused recovery, a refused surface, the recall hold and an unpublished passage.
