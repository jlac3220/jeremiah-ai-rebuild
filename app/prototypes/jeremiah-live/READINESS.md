# Jeremiah Live: owner-only activation readiness evidence

Assignment #81 7389831940. Prepared by Claude on branch `claude/modest-knuth-c7we5b`, stacked on pinned #108 `12396416f2f4e3ebe61c1a4f6ca190da7f94e059`. The #108 code is unchanged; this slice adds only this document, `test-readiness.mjs` and its npm script.

**Verdict: NOT READY. Nothing was activated, merged, deployed, configured or paid for.**

Two kinds of item stand between the code and a first owner-only session:
- **Committed records**, each a reviewed commit:
  - independent safety acceptance (Codex);
  - the owner's paid approval.
- **Provider facts.** These could not be documentation-verified from this sandbox; see §2.

`test-readiness.mjs` A1 proves that with a complete configuration, the two committed records are the **only** locks still closed.

**Scope.** "Live activation" here means the **controlled speech path** voice preview (`VOICE_PREVIEW.md`): hold-to-talk, server pipeline, then TTS of approved text only. The generative WebRTC Live session (`BLOCKERS.md`) is **not** part of this activation. It stays closed: `protocol.verified` is false, the sideband and delegation are unverified, and `prePlaybackAuthorization` is false.

## 1. Acceptance contract and consolidated matrix

These are the frozen invariants (ChatGPT collaboration rule, #81 7389589685). Every finding family below maps to one or more of them.

| # | Invariant | Where it is enforced |
|---|---|---|
| I1 | **Standards-only.** Teach only published adult OG and NB standards; everything else gets one fixed redirect | `safety/approvedCorpus.mjs`, `liveCorpusManifest.mjs`, `inputClassifier.mjs` |
| I2 | **Exact KJV evidence.** Every quotation is verbatim KJV from the selected evidence; references must match | `safety/scripture.mjs`, `outputValidator.mjs` |
| I3 | **Brief human redirects.** Non-teaching speech is a fixed, owner-approved script (hash `acb9ef65…3fc2f`) | `safety/scripts.mjs` `SCRIPT_REVIEW` |
| I4 | **Authorization before playback.** No audio or caption byte before single-use redemption for the current turn and epoch | `turnAuthorizer.mjs`, `speechChannel.mjs` |
| I5 | **Fail closed.** Malformed, unknown, unreadable or uncertain means deny or halt, never clear | throughout; strict parsers |
| I6 | **$3 ceiling.** Every paid attempt reserves a verified upper bound on one cumulative ledger before sending; no refunds | `voiceLedger.mjs`, `durableState.mjs`, `realHarness.mjs` |
| I7 | **Owner-only activation.** Preview gate, owner auth, committed records, and an approval that expires and cannot outlive the model | `voicePreviewGate.mjs`, `paidApproval.mjs`, `acceptance.mjs` |

### Findings grouped by root cause

Status key: **Fixed** means fixed in the stack and covered by an offline test. No finding is open in code. "Recurring" marks a family that needed more than one round; for each, the last fix was a design change, not another patch.

| Family (root cause) | Findings | Invariant | Final fix (design) | Evidence |
|---|---|---|---|---|
| **A. Decision state not held by one authority.** Stale, forked or replayed decisions could be delivered | #96 F1, F2, F3; #99 F1 | I4 | Single-use redemption checks turn, expiry, exact text and assessment epoch in one place. Session progression is a durable compare-and-set on Redis | `test-safety.mjs` "Codex #96 F1"; `test-safety.mjs` "Codex #96 F2"; `test-safety.mjs` "Codex #96 F3"; `test-broker.mjs` "Codex #96 F1"; `test-voice.mjs` "Codex #99 F1"; `test-durable.mjs` "session progression CAS (real Lua)" |
| **B. Permissive parsing of provider data.** Malformed moderation read as clean | #96 F4; #99 F7 | I5 | Allow-list parse; unknown or missing is malformed, which denies at both layers | `test-safety.mjs` "Codex #96 F4"; `test-voice.mjs` "Codex #99 F7" |
| **C. Ambiguous quotation delimiting** (recurring: 4 rounds) | #96 F5; #104 F4; #105 F5; #107 F1 | I2 | **Redesigned in #108:** double quotes only, any length, one linear pass. Any non-apostrophe single quote refuses the answer. No reading fork remains, so none can be discarded | `test-safety.mjs` "Codex #107 F1"; `test-safety.mjs` "unsupported verse, misquotation" |
| **D. Check-then-act across awaits** (expiry; recurring: 4 rounds) | #97 F3; #99 F3; #104 F1; #105 F1 | I6, I7 | **Redesigned in #107:** one synchronous `beforeSend` directly before `fetcher` on every attempt, with nothing awaited in between | `test-voice.mjs` "Codex #105 F1"; `test-voice.mjs` "Codex #104 F1"; `test-latency.mjs` "Codex #97 F3 / #99 F3" |
| **E. Spend bounds from self-declared inputs** | #97 F1, F2, F4; #99 F4, F5, F6; #105 F4 | I6, I7 | Committed approval only, bound to the exact adapter models. Prices are positive and must equal env. Bounds come from verified audio samples and body bytes. Counters are durable and atomic. A locked voice is refused before any charge | `test-latency.mjs` "real harness: only the COMMITTED approval"; `test-latency.mjs` "Codex #97 F2"; `test-latency.mjs` "Codex #97 F4 / #99 F5"; `test-voice.mjs` "Codex #99 F4"; `test-voice.mjs` "Codex #99 F6"; `test-voice.mjs` "Codex #104 F2"; `test-voice.mjs` "Codex #105 F4"; `test-latency.mjs` "Codex #105 F4" |
| **F. Paid calls before moderation clears** | #97 F5 | I1, I5 | Speculation is refused on paid providers; `liveSafety` forces sequential moderation | `test-latency.mjs` "Codex #97 F5" |
| **G. Distributed voice-rejection and speech-lock state** (recurring: 4 rounds) | #99 F2; #104 F3; #105 F2, F3; #107 F2, F3, F4 | I5, I6 | One durable per-voice lock, taken atomically with the charge. Only a verified rejection sets the marker; anything uncertain keeps the lock. **Recovery is procedural** (§5), and its safety no longer rests on a client timeout | `test-voice.mjs` "Codex #99 F2"; `test-latency.mjs` "Codex #104 F3"; `test-voice.mjs` "Codex #105 F2"; `test-voice.mjs` "Codex #105 F3"; `test-voice.mjs` "Codex #107 F3"; `test-voice.mjs` "Codex #107 F4"; `test-durable.mjs` "speech lock (real Lua)"; `test-readiness.mjs` "B2: the same drill on REAL Lua" |
| **H. Script scope and trusted context** | owner clarification 7386018402; approval 7387108258; US context 7385684438 | I3, I7 | Hash-bound `SCRIPT_REVIEW`, adult and US only. The context is minted from server config after the owner check, never from request data | `test-safety.mjs` "owner script approval"; `test-safety.mjs` "script gate: trusted owner-only adult US context"; `test-voice.mjs` "preview context" |
| **Base gates** (not findings) | #96 slice | I1, I3, I4, I7 | Corpus, classifier, disclosure referrals, owner-only gate, fixed identity notice | `test-safety.mjs` "corpus: Ask has every pinned OG and NB adult standard"; `test-safety.mjs` "prompt injection and override attempts"; `test-safety.mjs` "explicit disclosures"; `test-voice.mjs` "gate: off by default"; `test-voice.mjs` "route: non-owner gets 403"; `test-voice.mjs` "open: the fixed AI-identity notice" |

`test-readiness.mjs` C1 checks that every test cited above exists in the named suite.

### Prototype-blocking vs production hardening

**Prototype-blocking (all open; none is a code defect):**
- Codex independent acceptance, recorded in `voice/acceptance.mjs`.
- The provider facts in §2.
- The owner's paid approval commit.
- Owner configuration (§3).

**Production hardening (accepted residuals for an owner-only, adult, ≤ $3 prototype; `CORRECTIONS.md` 1–10):**
- Approval authenticity rests on repository review.
- The teacher token bound is unverified against the provider's tokenizer.
- The audio-bound decoder assumption.
- Safety mode is per session.
- Strict parsing denies some legitimate text (single quotes, unknown moderation fields).
- Caller-clock skew in the speech-lock stale age. §5 no longer relies on it.
- A Redis failover can lose the latest write; the provider project budget is the backstop.
- Synthesis is serialised per voice.

## 2. Provider model, voice and pricing verification (documentation only)

**Status: BLOCKED from this sandbox.** `platform.openai.com` and `developers.openai.com` do not resolve under this session's network policy. Both `WebFetch` and `curl` fail before connecting. To verify, either allow those domains for the session, or have ChatGPT or the owner read the pages and record the answers.

| Fact to confirm (official page) | What the code assumes | Where recorded once verified |
|---|---|---|
| `gpt-4o-mini-tts` on `POST /v1/audio/speech` accepts voice `marin`, `response_format: mp3`, and streamed response bytes (TTS guide; model page) | `ADAPTER_MODELS.tts`; `TTS_VOICES=['marin']`; MP3 sniff | `VOICE_PAID_APPROVAL.voiceVerified`, `voiceEvidence` |
| `gpt-4o-mini-tts` input limit is at least 900 characters | `VOICE_BOUNDS.ttsMaxChars=900` | approval `pricingEvidence` note |
| `gpt-4o-mini-tts` pricing: text input per 1M tokens, audio output per 1M tokens, and audio tokens per second (pricing page) | reserved as one `maxAuthoredClipUsd` per clip | `pricing['gpt-4o-mini-tts'].maxAuthoredClipUsd` |
| `whisper-1` price per minute, and that it bills per audio duration | `transcriptionUsdPerMinute` × 16 s worst case | `pricing['whisper-1']` |
| `omni-moderation-latest` is free of charge | moderation reserves 0 but still counts an attempt | `pricingEvidence` |
| The teacher model (`JEREMIAH_OPENAI_MODEL_FAST`, the owner's existing value) input and output per 1M tokens, and that it honours `max_output_tokens` | bytes + 2048 input tokens + 300 output tokens | `models.teacher`, `pricing[teacher]` |
| Shutdown dates: `gpt-4o-mini-tts` (code: 2027-01-06, ChatGPT-cited) and `whisper-1` (deprecations page) | only the TTS date is enforced | `server/modelRetirement.mjs` |
| Error shape on `/v1/audio/speech`: `error.param` and `error.code` for voice/model rejection versus unrelated parameters | `classifySpeechFailure` allow-lists | `durableState.mjs` |

**Secondary-source leads (search snippets, NOT evidence; do not commit them as `pricingEvidence`):**
- gpt-4o-mini-tts: about $0.60 per 1M text input tokens and $12 per 1M audio output tokens (an aggregator says $10). That is roughly $0.015 per minute of audio.
- whisper-1: $0.006 per minute.
- A third-party tracker reports a gpt-4o-mini-tts shutdown on 2027-01-06, which matches the code, and a **whisper-1 shutdown on 2027-02-26**.
  - If confirmed, add `whisper-1` to `MODEL_RETIREMENTS`.
  - It does not change today's bound: the earlier TTS date already caps any approval.

**Planning consequence for the owner (to be rechecked with verified prices).** Reservations are upper bounds, and they are never refunded.
- The TTS bound is `maxAuthoredClipUsd` ≥ (text tokens × input price) + (maximum clip seconds × audio tokens per second × output price).
- 900 characters is roughly 60 s of speech, so the lead price gives about $0.015 per clip at the bound. With a 2–3× margin, $0.03–$0.05 is reserved per clip.
- At $0.03, 120 benchmark turns reserve about $3.60 for TTS alone. **The approved 120-turn benchmark therefore cannot finish under the shared $3 cap with conservative bounds**, before any preview use.
- The run stops at the cap and fails closed, which is safe but incomplete.
- The owner decision needed (no cap change is proposed): accept a smaller benchmark, such as 2 × 30 turns, or accept that the run stops at the cap.

## 3. Exact configuration and approval requirements

The order is fixed, and each step is a separate owner action. The lock details are in `ACTIVATION_CHECKLIST.md`; only the deltas are stated here.

1. **Codex acceptance.** A reviewed commit sets `VOICE_SAFETY_ACCEPTANCE` to `{independentSafetyAcceptance:true, reviewer, evidence}`. It is evidenced against the §1 matrix at a pinned head.
2. **Provider facts (§2).** Recorded by whoever can read the official pages, with links and the date.
3. **Paid approval commit.** A reviewed commit to `voice/paidApproval.mjs` sets:
   - `approved:true`;
   - `approvalRef:'#81 <owner comment>'` or `#70 …`;
   - `approvedBy:'owner'`;
   - `expiresAt` no later than `2027-01-06T00:00Z`, recommended within 7 days of the session;
   - `capCents` ≤ 300;
   - `voice:'marin'`, with `voiceVerified:true` and `voiceEvidence`;
   - `models` equal to `{transcribe:'whisper-1', moderation:'omni-moderation-latest', tts:'gpt-4o-mini-tts', teacher:<JEREMIAH_OPENAI_MODEL_FAST>}`;
   - `pricing` with positive values, plus `pricingEvidence`;
   - `benchmark:{approved, maxTurns}`, set per the §2 decision.
4. **Preview-scoped variables**, from `activation/preview.env.template`, set only as Vercel **Preview** variables scoped to the one branch.
   - **Precondition:** `OPENAI_API_KEY` in that scope belongs to a **separate OpenAI project with a hard project budget**, and production does not use it. §5 revokes that key.
5. **Offline check.** Run `node scripts/live-voice-activation-check.mjs --env-file <filled copy>` and expect exit 0.

## 4. Owner-only preview runbook (first session)

**Before you start:**
- §3 is complete, and the offline check exits 0.
- The OpenAI dashboard for the preview project is open.
- The Upstash console for the pilot database is open, in case the kill switch is needed.

**Run the session:**
1. Deploy the one preview branch. Open `GET <preview>/api/jeremiah/live-voice?action=status` as owner.
   - **Expect:** `available:true`, `blockers:[]`, `speechLock.state:'free'`, and the ledger at its recorded spend.
   - **Anything else:** stop.
2. Open `<preview>/#live-voice` signed in as the owner, on an iPhone in Safari, then on desktop.
3. The first audio must be the identity notice, spoken in Marin with matching captions.
4. Ask one in-scope question, for example "What does Deuteronomy 6:4 teach about God?"
   - **Expect:** an answer grounded only in KJV `OG.1.1.18`, with captions equal to the speech.
5. Ask one off-topic question.
   - **Expect:** exactly the `redirect` script ("I don’t discuss that subject. Let’s return to what we’re learning.")
6. Press Talk during playback (barge-in). Playback must stop.
7. End the session. Compare `status` ledger spend with the dashboard usage for the same window. The ledger must be **at least** the dashboard figure.

**Stop at once (kill switch, `ACTIVATION_CHECKLIST.md`) if any of these happens:**
- audio plays without matching captions;
- any non-KJV or unsupported quotation is spoken;
- any wording other than an approved script is used for a redirect or referral;
- dashboard spend exceeds the ledger;
- any non-owner can reach the route.

**Afterwards:** move only the facts observed in this session from "documentation-confirmed" to "live-validated".

## 5. Recovery without a timeout assumption: quarantine, disable, drain, decide, recycle

**The problem (ChatGPT 7389831940).** A client timeout or abort does not prove the provider has stopped working on the request. So the existing 10-minute stale age must not be the evidence that recovery is safe.

**Why recovery can be safe anyway.** Two invariants make the question "has the remote work ended?" irrelevant to spend and to playback:
- **S1: charged before sending.** The in-flight request's upper bound was reserved on the shared ledger **before** it was sent (`SPEECH_RESERVE`), and it is never refunded. Remote work that is still running cannot add spend beyond what the cap already counts.
- **S2: nothing new can start.** Recovery mode refuses every reservation on every instance before any charge. An exhausted attempts counter refuses every paid stage. A revoked key makes the provider refuse anything sent anyway. A recycled deployment discards any late response, and audio is forwarded only after a confirmed finish.

The only thing left to decide is whether the uncertain request was a voice rejection. **That decision comes from provider evidence, never from elapsed time.**

The `test-readiness.mjs` drill (B1 on the JS twin, B2 on real Lua) asserts each step.

1. **Quarantine** (instant, all instances, no deploy):
   - Run `ownerBeginSpeechRecovery(evalFn,'marin',{ref:'#81 <id>'})`.
   - Record the current `…:ledger:v1:attempts`, then `SET` it to the configured attempt cap.
   - **Check:** `status` shows `voice-lock-recovering`, and the ledger does not move.
2. **Disable** (provider-side, independent of our code and clocks):
   - Revoke the **preview project** key in the OpenAI dashboard. This is valid **only** under the §3 step 4 precondition. If production shares the key, skip the revoke, and never revoke a key the live pilot uses.
   - Delete `JEREMIAH_LIVE_VOICE_PREVIEW` from the preview scope.
3. **Drain.** Redeploy the preview, so the route answers 404 and old function instances are retired. Then wait until the preview project's dashboard usage shows no activity after the lock time.
4. **Decide** from the dashboard or provider logs for the lock's request:
   - **Rejected, or the outcome cannot be established:** set the marker (`SET …:voice-rejected:marin 1`). The voice stays off until a new owner decision.
   - **Established as not a rejection:** run `ownerRecoverSpeechLock(evalFn,'marin',{expectedValue:<exact value from status>})`. It is an atomic compare-and-delete. Its stale-age guard is kept only as an extra layer, not as proof.
5. **Recycle:**
   - Create a new preview-project key and set it in the preview scope.
   - Re-add the gate variable and redeploy.
   - Run `ownerEndSpeechRecovery`.
   - Restore the attempts counter to the recorded value. Never lower it, and never touch `…:micros`; the money counter stays cumulative.
   - Check `status`: blockers empty, ledger unchanged except for the drained request's reservation.

**No online recovery is relied on.**
- The warm-instance epoch resume (#107 F4) is never needed, because step 5 always recycles.
- **Optional simplification (for ChatGPT and Codex to decide; not implemented here, #108 stays pinned):** remove the epoch auto-resume, so a halted instance always requires a recycle. That deletes a piece of online machinery and its clock dependence, and the cost is availability only.

## 6. Offline smoke evidence (this head)

All runs are offline, from `app/`, with no paid call and no network beyond a throwaway `127.0.0.1` redis-server.

| Suite | Result |
|---|---|
| `test:live-readiness` (new) | 7 (A1–A3 readiness, B1–B2 drill on twin and real Lua, B3, C1 matrix integrity) |
| `test:live-voice` | voice 42, durable 4 (real Lua) |
| `test:live-safety` | 34 |
| `test:live-latency` | 22 |
| `test:live-e2e` | 9 |
| `test:live-broker` | live, broker 27, store 6 |
| `test:live-stt` | 16 |
| `test:live-mock` | 14 |
| Activation check on the template | NOT READY, exit 2 |

No paid Jeremiah or OpenAI call was made, the $3 cap is unchanged, and nothing was activated, merged, deployed or reconfigured. The approved lesson and Practice are unchanged.
