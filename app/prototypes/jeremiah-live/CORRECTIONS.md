# Jeremiah Live: consolidated Codex corrections

Assignment #81 7386177674 (retriggered by 7386475943 and 7386559959). It consolidates:
- the Codex advisory reviews of #96 (7385802476), #97 (7385937288) and #99 (7386152850);
- the owner's script clarification, #81 7386018402.

**Base:** #103 `42424d3`, stacked on the pinned heads #96–#103, which are untouched.

**Status:** draft. Nothing is active. No paid call, merge, activation or settings change was made.

Codex findings are advisory. This document is evidence for the next independent review. It is not acceptance.

All tests are offline. Run them from `app/`. `test-durable.mjs` (part of `npm run test:live-voice`) runs the new Redis scripts on a throwaway local `redis-server`, and skips if none is installed.

## #96 safety gate (`safety/`, `brokerCore.mjs`)

| # | Finding | Status | Fix (source) | Evidence (tests) |
|---|---|---|---|---|
| 1 | Live relay bypasses the single-use playback authorization | **Fixed** | See (a) below. | `test-safety.mjs` "Codex #96 F1"; `test-broker.mjs` "Codex #96 F1" |
| 2 | Repeat can replay teaching during assessed recall | **Fixed** | `turnAuthorizer.mjs` (operational branch): a repeat during assessment gives only the fixed hold. Repeating a teaching answer re-checks the CURRENT protected passages (`outputValidator.protectedHit`) and denies on a match. | "Codex #96 F2" |
| 3 | An in-flight answer survives an assessment change | **Fixed** | See (b) below. | "Codex #96 F3", cases a–e |
| 4 | Malformed moderation categories read as clear | **Fixed** | See (c) below. | "Codex #96 F4": 10 malformed shapes at both stages |
| 5 | Short and single-quoted quotations skipped | **Fixed** | See (d) below. | "Codex #96 F5": 7 refused, 5 accepted |

(a) Finding 1:
- `brokerCore.askSafely` → `liveSafety.redeemDelegation` → `turnAuthorizer.redeem` runs before any text leaves the broker.
- Redemption is single use. It requires the session's current turn, an unexpired authorization, the exact text and the current assessment epoch.
- If redemption fails, the fixed unavailable line is sent instead.
- A safety layer without `redeemDelegation` is a broker blocker (`safety-not-accepted`).

(b) Finding 3:
- `turnAuthorizer.mjs`: `setAssessment` increments an epoch on any real change.
- Pending decisions check the epoch after every await and become `superseded`.
- `redeem` refuses authorizations minted under an older epoch, and any authorization that is not for the current turn.
- This covers the speech channel and NDJSON streaming, because the stream begins only inside the sink after a redemption.

(c) Finding 4:
- `turnAuthorizer.readModeration`: `categories` must be an array of known names.
- `flagged` must agree with the categories.
- A missing, unknown, non-string or contradictory value is malformed, and the turn is denied.

(d) Finding 5:
- `scripture.quotedSpans` returns every span: double, curly double, curly single and word-bounded straight single quotes, of any length.
- `outputValidator` validates each span with whole-word matching (`containsWords`; "is on" no longer matches "is one").
- The only exception is a quoted vocabulary term of a cited standard.
- Unbalanced double quotes are refused.

## #97 benchmark (`latency/`, `bench-latency-real.mjs`)

| # | Finding | Status | Fix (source) | Evidence (`test-latency.mjs`) |
|---|---|---|---|---|
| 1 | Paid CLI accepts unauthenticated, self-asserted approval | **Fixed** | See (e) below. | "only the COMMITTED approval authorizes" (incl. static CLI check) |
| 2 | Replaying an approval resets the limits | **Fixed** | See (f) below. | "Codex #97 F2"; `test-durable.mjs` (real Lua, 12 concurrent turns at cap 5, 30 concurrent reservations) |
| 3 | Requests continue after expiry | **Fixed** | `createLedger`: expiry is checked in `reserve` and again in `beforeSend`, just before `fetch`. That covers every call, including fixtures (`synthFixture`) and pre-rendering. `turn()` also checks it. | "Codex #97 F3": expiry mid-run, during the awaited reservation, and on turns |
| 4 | Estimates under-reserve; no reconciliation | **Fixed** | See (g) below. | "Codex #97 F4" |
| 5 | Paid `allSafe` sends questions before input moderation clears | **Fixed** | See (h) below. | "Codex #97 F5" |

(e) Finding 1:
- The CLI takes no approval file, and `--approval` is refused.
- `authorizePaidBench` defaults to the committed `VOICE_PAID_APPROVAL`, and the CLI passes only that record.
- It is bound to the record's exact adapter models, teacher, verified voice, positive prices, `capCents`, `benchmark.approved`, `benchmark.maxTurns`, expiry and TTS retirement.

(f) Finding 2:
- Turns are counted per approval identity (sha256 of the canonical record) in Redis (`durableState.BENCH_TURN`).
- Money goes on the shared preview counters (`LIMIT_SCRIPT`). Both are atomic EVALs, so they survive restarts, replays and concurrent runs.

(g) Finding 4 (`realHarness.benchBounds`):
- Transcription: verified WAV length rounded up to whole seconds, plus 1 s.
- TTS: the approved per-clip maximum, for text within the TTS limit.
- Teacher: (whole body bytes + 2048) input tokens, which includes instructions and schema, plus `max_output_tokens`. That value is also sent in every request.
- Paid stages must reserve a positive amount.
- Provider-reported teacher usage is reconciled. Any excess is added with `LEDGER_ADD`, the ledger trips, and every later call refuses.
- The ledger is our pre-send ceiling, which is not the provider's bill (`state().note`, LATENCY.md).

(h) Finding 5:
- `allSafe` is refused on paid providers, and the paid plan uses `allSafeSequential`.
- The real teacher refuses any question whose input moderation did not clear in this run. A flagged or malformed result does not clear it.
- `liveSafety` forces `parallelInputModeration:false` for every route path.

## #99 voice preview (`voice/`)

| # | Finding | Status | Fix (source) | Evidence (`test-voice.mjs` unless noted) |
|---|---|---|---|---|
| 1 | Older session token can roll back safety mode; concurrent forks | **Fixed** | See (i) below. | "Codex #99 F1": rollback after disclosure, cross-instance continuation, concurrent fork, unknown session, release on transcription failure, Redis down. Also `test-durable.mjs` (20 concurrent claims on real Lua, exactly 1 wins) |
| 2 | Voice-rejection lock never read from Redis | **Fixed** | See (j) below. | "Codex #99 F2": second instance, marker set mid-turn, unreadable marker; `test-durable.mjs` |
| 3 | Reservations ignore approval expiry | **Fixed** | `voiceLedger.createVoiceLedger` checks `approvalLive` on every reservation. `openAIRequest` calls the reservation before EVERY attempt, retries included. The benchmark is covered by #97 finding 3. | "Codex #99 F3": expiry right after transcription means no further provider call |
| 4 | Approved prices may apply to different models than the adapters call | **Fixed** | See (k) below. | "Codex #99 F4" |
| 5 | Zero benchmark prices defeat the cap | **Fixed** | `paidBenchBlockers` and `benchBounds` require positive approved prices. `createLedger` refuses a zero reservation for any paid stage. | `test-latency.mjs` approval and bounds tests |
| 6 | MP4 metadata does not bound billable audio | **Fixed** | See (l) below. | "Codex #99 F6": forged 2 s / 30 s file returns 413; fragmented; Opus, two tracks, AAC Main, no samples and garbage return 422; real ffmpeg AAC files when ffmpeg is installed |
| 7 | Incomplete moderation responses pass as clean | **Fixed** | See (m) below. | "Codex #99 F7" (8 malformed shapes; end to end the teacher is never called) |

(i) Finding 1:
- New `voice/durableState.mjs` session progression. Each session has a Redis record of the last claimed turn.
- A turn may proceed only if its signed token's `lastDecided` equals that record. It then claims its turn atomically (`SESSION_CLAIM`).
- Older tokens and concurrent forks get 409 `session-superseded`. An unknown session gets `session-unknown`.
- The claim is released (compare-and-set) only when transcription failed before any decision.
- If Redis is unavailable, the route returns 503 before any provider call.

(j) Finding 2:
- The route reads the durable marker before computing readiness on every request.
- The TTS reservation reads it again before EVERY TTS attempt, retries included.
- An unreadable marker blocks with `voice-rejection-unverified`.

(k) Finding 4:
- `paidApproval.ADAPTER_MODELS` is the single definition; `voiceAdapters.VOICE_MODELS` re-exports it.
- `paidApprovalBlockers` requires `models.transcribe`, `models.moderation` and `models.tts` to equal it.
- Each reservation refuses a model that is not the approval's model for that stage, and prices with the APPROVED positive price.

(l) Finding 6:
- New `voice/audioBound.mjs`. The bound is AAC access units (from `stsz` plus every `trun`) × 1024 ÷ the AAC core sample rate (from `esds` AudioSpecificConfig), taking the maximum with the timing tables and the declared durations.
- It refuses anything else: non-mp4a, more than one track or sample description, AAC types other than LC, SBR or PS, or no samples.

(m) Finding 7:
- `voiceAdapters.mapModeration` requires a boolean flag for every thresholded category, and a finite score in [0, 1].
- Unknown provider categories marked true, or scored at 0.5 or above, flag as `other`.
- The benchmark uses the same mapping.

## Owner script clarification (#81 7386018402)

`safety/scripts.mjs` changes four referrals: `safety-adult`, `safety-adult-self-harm`, `safety-minor` and `safety-minor-self-harm`.
- They are now **geography-neutral**: no 911 or 988.
- The adult referral is the owner's proposed wording, verbatim.
- Self-harm adds a brief, immediate referral to a trusted person or qualified support service.
- Minors are directed to a safe trusted adult, not necessarily a parent.
- Immediate danger goes to local emergency services. There is no counselling.

**Fail closed:** the provisional approval was hash-bound to the previous wording (`f9c75f91…`), so the script gate closed (`safety-scripts-unreviewed`) until a new owner record. **Update:** the owner approved the revised wording (#81 7387108258); `SCRIPT_REVIEW` is now bound to `acb9ef65…3fc2f` for the owner-only adult US private preview (stacked draft on #104). Minor rollout remains unapproved.
- `SCRIPT_REVISION.proposedWordingSha256 = acb9ef65e259437d728270aa8d7ced596d59d8881632eab4482e328373b3fc2f` names the exact new wording.
- The owner approves by committing a new `SCRIPT_REVIEW` with that hash.
- Independent review is still required.
- The scope is unchanged (owner-only, adult, US). No audience or access was widened.

## Owner script approval binding (#81 7387108258)

- `SCRIPT_REVIEW` is bound to `wordingSha256 = acb9ef65e259437d728270aa8d7ced596d59d8881632eab4482e328373b3fc2f`, which is the exact current wording. It cites approval 7387108258 and supersedes 7384674134.
- Scope: `audiences:['adult']` and `locale:'US'`, owner-only private preview. `notApprovedFor` includes `minor-rollout`.
- The script gate opens only in the trusted owner, adult, US context. `no-independent-safety-acceptance`, `paid-not-approved` and the activation locks keep every route closed.
- Tests: `test-safety.mjs` shipped state and "owner script approval"; `test-voice.mjs` shipped state.

## #104 follow-up (Codex 7387216202, run 47167147182)

| # | Finding | Fix | Tests |
|---|---|---|---|
| 1 | Approval can expire during the awaited reservations | `voiceLedger.mjs`: after the shared Redis reservation, the pilot budget reservation and the optional `preSend` gate (the durable voice-rejection read for TTS), expiry is re-checked **synchronously**. Nothing awaits between that check and `fetch` in `openAIRequest`. The route passes its voice gate as `preSend`, so the marker read also happens after the reservations. | `test-voice.mjs` "Codex #104 F1": expiry during each of the three awaits, plus end to end with zero provider requests |
| 2 | Duration bound assumed AAC for any `mp4a` | `audioBound.mjs`: `objectTypeIndication` must be `0x40` (MPEG-4 Audio) and `streamType` audio. This refuses MP3 (`0x69`/`0x6B`) and MPEG-2 AAC (`0x66`–`0x68`). Explicit SBR/PS configs must have an AAC LC core. Exactly one `esds`, a v0 sample entry and a zero `esds` version are required. Anything else gives `null`, which is refused before any provider call. | `test-voice.mjs` "Codex #104 F2": 9 forged configs, plus a real ffmpeg MP3-in-MP4 file, all refused with zero provider calls. HE-AAC and HE-AAC v2 over LC are still bounded. |
| 3 | Benchmark synthesis bypassed the voice-rejection lock | `realHarness.mjs`: every speech, fixture and prerender request reads the shared durable marker after reserving and before `beforeSend()`. `rejected` gives `voice-rejected`, and unreadable gives `voice-rejection-unverified`. A provider 4xx voice/model rejection (not 401, 403 or 429) writes the marker. The preview then reads it, and the run stops. | `test-latency.mjs` "Codex #104 F3": pre-locked, locked mid-run, unreadable marker, benchmark rejection seen by the preview, and non-rejection statuses |
| 4 | Single-quoted passages containing apostrophes were skipped | `scripture.mjs` `singleQuoteScan`: each `'` `’` `‘` is classified by its neighbours. Word-internal marks are apostrophes. Openers and closers are positional. An `s'` inside a quotation keeps **both** readings, emitting the prefix span and staying open, so a fabricated tail cannot hide behind a possessive. A spaced, nested, stray or unterminated mark is ambiguous, and `unbalancedQuotes` makes the validator refuse it. | `test-safety.mjs` "Codex #104 F4": 10 refused and 6 accepted answers, plus parser-level cases |

## #105 follow-up (Codex 7388161206, run 47173344153; assignment #81 7388195122)

Built on pinned #105 head `b3ff004`. #104/#105 heads are untouched.

| # | Finding | Fix | Tests |
|---|---|---|---|
| 1 (blocking) | Approval could expire between the async reservation and `fetcher` | `server/openaiService.mjs` `openAIRequest` takes an optional **synchronous** `beforeSend` hook. It runs on every attempt, retries included, directly before `fetcher`, with no `await` in between. `createVoiceLedger` exposes `reserve.beforeSend` (an expiry check). All four Live adapters pass it. Production callers pass nothing and are unchanged. | `test-voice.mjs` "Codex #105 F1": expiry in a microtask queued after the reservation resolves, expiry after the retry's reservation, the unchanged default, and each of the 4 stages end to end. Mutation-checked: removing the hook fails the test. |
| 2 (blocking) | A failed rejection-marker write let fresh instances synthesize again | There is now a durable **per-voice synthesis lock** (`voice/durableState.mjs`). `SPEECH_RESERVE` takes it atomically with the charge. `SPEECH_FINISH` sets the marker and releases the lock in one step, after the provider answers. If the outcome cannot be confirmed (the finish write fails, a crash between send and finish, or an unclassifiable 4xx), the lock is **kept**. It has no TTL, so every instance refuses (`voice_synthesis_busy`, then `voice-lock-unconfirmed` after 10 minutes) until the owner recovers it (VOICE_PREVIEW.md). The failure is surfaced as `voice_rejection_unpersisted`, `voice_lock_unpersisted` or `voice_outcome_unconfirmed`, never as the plain provider error, and the instance or run halts. | `test-voice.mjs` and `test-latency.mjs` "Codex #105 F2" (failed write, fresh instance, stale lock, crash, failed finish after an accepted request, owner recovery); `test-durable.mjs` on **real Lua** (TTL = -1, concurrency, compare-and-delete) |
| 3 (important) | Any speech 4xx set the global marker | `classifySpeechFailure`: only a 4xx whose allow-listed `error.param` is `voice` or `model`, or `code` `model_not_found`, counts as a rejection. A 4xx naming another cause (for example `response_format` on the WAV fixture, `input` or `speed`), 401, 403, 429, 5xx, network errors and timeouts release the lock with no marker. A 4xx we cannot classify keeps the lock: it fails closed without being called a rejection. `OpenAIServiceError.provider` carries only allow-listed facts. Logs are unchanged. | "Codex #105 F3" in both suites: 12 preview cases and the Codex WAV example on the benchmark path |
| 4 (important) | A locked benchmark consumed budget without sending | The marker and lock are checked **inside** the same atomic script, before the shared ledger is charged and before the pilot budget is reserved. | "Codex #105 F4": 25 fresh benchmark invocations against a rejected voice charge 0 attempts and 0 micros. A busy lock charges nothing. The holder's retry is admitted. |
| 5 (important) | A possessive after a valid quotation ending in `s` failed grounding | `singleQuoteScan` now tracks every **consistent** delimitation, with up to 16 readings before it fails closed. An `s'` before punctuation or the end is a closer, and outside a quotation it is a stray mark, not a possessive. An `s'` followed by a space and a word forks the reading. Inconsistent readings are dropped. The validator requires **every** consistent reading to be fully KJV-supported, so a possessive can never make a fabricated tail pass. | `test-safety.mjs` "Codex #105 F5": the exact Codex example passes (plus curly and full-stop variants), and 6 adversarial variants are refused. Mutation-checked: accepting "any reading" fails the test. |

**Simplification considered:** removing the benchmark synthesis paths entirely. They were kept because the owner-approved #97 plan depends on fixtures and prerender. Instead, every synthesis path now goes through the same single lock, with one code path in `realHarness.mjs`.

## Cross-slice interactions

- **Moderation shapes:** the voice adapter's strict mapping feeds the authorizer's strict reading (`flagged` plus known categories). An adapter `null` is malformed at both layers, so the decision is deny.
- **Current-turn redemption:**
  - The voice pipeline restores a fresh authorizer per request and calls `beginTurn(turnId)` before deciding, so redemption for that turn works.
  - The opening notice is turn 0.
  - The Live relay redeems through `redeemDelegation` against the same session's turn counter.
- **Assessment epochs:** the epoch check sits inside `redeem`. Every delivery path (speech channel, NDJSON stream, relay) is therefore covered by one check. The voice preview never sets an assessment today; Live wires it through `liveSafety.setAssessment`.
- **One approval, one cap:**
  - The preview and the benchmark read the same committed record, prices and models.
  - Both reserve on the same Redis counters.
  - Expiry is checked before each attempt in both.
- **Progression versus ledger:** a released claim (failed transcription) does not refund its reservation. The ledger over-counts and never under-counts.
- **Speculation:** `liveSafety` forces sequential moderation for every route path. Only the offline mock latency study can enable `parallelInputModeration`.
- **Scripts:** with the wording changed, both the preview and Live stay closed even if every other lock opens. Activation now needs all of these: owner script approval, independent acceptance, the paid approval and the configuration.

## Residual limitations (not eliminated, stated honestly)

1. **Approval authenticity** rests on the reviewed commit to the repository, with no runtime cryptographic owner signature. Someone who can change code and holds the API key is outside this control, as they could call the provider directly.
2. **Teacher token bound:** bytes + 2048 is assumed to be an upper bound on input tokens. It has not been verified against the provider's tokenizer. Reconciliation catches an overrun after one call, and that call's cost is already spent. The provider project budget remains the external backstop.
3. **Audio bound:** it admits only MPEG-4 Audio AAC (LC, or SBR/PS over LC) and assumes standard decoding (at most 1024 core-rate frames per access unit), and that the provider decodes only the referenced samples. Implicit SBR is still bounded at the core rate, so it over-estimates. Neither has been verified against the provider's decoder (no paid call).
4. **Safety mode is per session.** Opening a new session starts without safety mode. The preview is owner-only and adult, and a new session starts with the identity notice.
5. **A failure after a decision**, such as sealing the token, leaves the session advanced, and the learner must reopen. This is deliberate (fail closed).
6. **Strict parsing can deny legitimate content.** If the provider adds or renames moderation fields, turns are denied until the mapping is updated. Positional single-quote parsing refuses ambiguous marks, such as a leading elision ('tis), a dropped-g (goin') or a spaced quote mark, even in a valid answer. Both fail closed.
7. **The Live relay stays off:** `protocol.delegation` is unverified, and `prePlaybackAuthorization` is false. The redemption fix is tested offline only.
8. **The voice-rejection marker has no automatic expiry in practice** (a 10-year TTL). Clearing it is a manual owner action (ACTIVATION_CHECKLIST.md).
9. **Distributed outage limits of the speech lock (Codex #105):**
   - The lock serialises synthesis per voice across every instance. Concurrent preview and benchmark synthesis gets `voice_synthesis_busy`, which fails closed.
   - A Redis outage refuses all synthesis (`voice_rejection_unverified`).
   - A lock left by a crash, a lost finish reply or an unclassifiable 4xx needs explicit owner recovery. Availability is traded for no repeat spend.
   - A Redis failover that loses the most recent write (asynchronous replication) could lose a just-written marker or lock. The provider project budget remains the external backstop.
   - Classification relies on the provider's `error.param` and `error.code`. If the provider changes them, the result becomes `uncertain`, which keeps the lock: it fails closed, it is never misclassified as clear.
10. **Single-quote readings:** text with more than 16 simultaneous readings fails closed, and so does a genuine KJV quotation with an internal plural possessive directly before punctuation. Prose *outside* quotation marks is governed by the other validator checks, not by the quotation check.
