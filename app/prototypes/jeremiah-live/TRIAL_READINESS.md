# Owner-only real conversation trial: speech cost bound and activation plan

Assignment #81 7414709458. Baseline #121 `a2d606b`. Development and offline tests only. No provider call, no settings change, no deploy and no gate bypass happened.

## 1. The missing pre-call speech cost bound

**Finding: the current adapter cannot qualify.** `gpt-4o-mini-tts` with voice Marin bills **audio output tokens**. The provider documents only an **input** limit of 2,000 tokens for this model. It documents no maximum output length and no duration cap for a request. So no figure known before the call bounds what one clip costs. The existing `maxAuthoredClipUsd` would be an estimate supplied with the approval, and the brief rules out estimates as a cap.

- Evidence status: the provider pages still can't be reached from the build sandbox (HTTP 403 at the proxy). These facts come from search summaries of `developers.openai.com/api/docs/models/gpt-4o-mini-tts` and `.../tts-1`. They are not full-page reads.
- Aborting a stream early does **not** bound spend: whether generation that has already started is billed is not documented.

**Bounded path (built and tested offline):** a character-billed speech profile.

| Voice (env `JEREMIAH_LIVE_VOICE_TTS_VOICE`) | Model | Billing | Pre-call ceiling | Paid activation |
|---|---|---|---|---|
| `ash` | `tts-1` | per input character, $15 / 1M characters (provider model page, search summary) | **Exact.** `ceil(UTF-8 bytes of the exact authorized input × $/1M chars)` micro-dollars. UTF-8 bytes are never fewer than characters, however the provider counts them | **Allowed** once every other lock is open |
| `marin` (default) | `gpt-4o-mini-tts` | per audio output token | **None documented** | **Refused** with `tts-cost-bound-unenforceable`, in config, approval, ledger and benchmark |

What the code enforces (`voice/paidApproval.mjs`, `voice/voiceLedger.mjs`):
- **Exact pricing:** the TTS reservation parses the **exact request body** that is about to be sent, so the text priced is the text spoken. A body that can't be parsed, or that names another model, is refused (`tts_body_unpriceable`).
- **Price checks:** a missing, zero or implausible price (over $100 per 1M characters) is refused before any charge.
- **Voice:** each voice names exactly one model. The voice is chosen explicitly in the environment **and** in the committed approval, and is never substituted.
- **No instructions:** `tts-1` takes no `instructions`, so none are sent.
- **Pre-playback authorization is unchanged.** The order is still authorizer, then speech channel redeem, then speaker. The speaker is still called only with redeemed text. Only the model and the price arithmetic changed.
- **Retirement:** `tts-1` is added to `server/modelRetirement.mjs` with the same documentation-cited shutdown, 2027-01-06. An approval can't outlive it.

**Owner trade-off:** this path uses **Ash, not Marin**. The owner earlier preferred Marin, so this needs an explicit owner decision. Neither voice is substituted silently.

## 2. Worst case under the existing $3 ceiling (bounded profile)

These reservations are computed by the real code (`stageReservation`), using the verified prices from #81 7391299705 for `gpt-6-luna` and `whisper-1`, and $15 / 1M characters for `tts-1`:

| Stage | Reservation |
|---|---|
| Identity notice (opening clip) | 2,055 µ$ |
| Transcription (16 s verified worst case) | 1,600 µ$ |
| Moderation ×2 | 0 µ$ (free; still counted as attempts) |
| Teacher (5.4 KB body + 2,048 + 300 output tokens) | about 900 µ$; it grows slightly with history |
| Answer TTS, 60 words | about 4,500 µ$ |
| Answer TTS, 900-character maximum | 13,500 µ$ |

- **Worst-case spoken turn:** about $0.016. **Typical:** about $0.007. The $3 ledger therefore covers at least **187 worst-case turns**.
- **Recommended trial budget:** `JEREMIAH_LIVE_VOICE_BUDGET_CENTS=100` covers about 60 worst-case turns. That is enough for 2 devices × 10–15 turns, with room left over.
- **Daily call limit:** the pilot's paid daily cap still applies, `PILOT_MAX_DAILY_PROVIDER_CALLS`, default 100. Each spoken turn makes 3 paid calls (transcribe, teacher, TTS), so about **30 turns per day** at the default.

## 3. Trial acceptance instrumentation (built)

- **True end of speech.** The hands-free detector's `end` event now carries `lastVoiceAt`, the last voiced frame. Latency is measured from there to the audio element's first `playing` event, on the device's monotonic clock. The 0.85 s silence wait is **included**, not hidden. Previously the timer started only when the recorder stopped.
- **Copy trial report** (on the Response timing card). It produces JSON for **one device**:
  - `device`: `iphone-safari`, `iphone-other-browser`, `desktop` or `other-mobile`.
  - Turn counts by mode: spoken, played, typed and discarded.
  - The number of barge-ins.
  - End-of-speech-to-first-playback p50, p90, p95 and max.
  - `checks`:
    - `handsFree`: 3 or more spoken turns answered aloud.
    - `interruption`: a barge-in followed by a later spoken turn that played.
    - `followUp`: 2 or more consecutive spoken teaching turns. This reports **`owner-to-confirm`, never `pass`**, because whether the answer actually follows the previous one is a listening judgement.
    - `latencyMeasured`.
- The report contains **no captions, transcripts, audio or tokens**. Nothing is sent or stored; the owner copies it into #81.

## 4. Shortest activation plan (each step is an owner action, in this order)

1. **Decide the voice for the trial.** Ash on `tts-1` (enforceable bound) is **recommended**. Marin stays blocked until the provider documents a per-request output limit.
2. **Confirm provider facts on the official pages:**
   - `tts-1` price per 1M characters;
   - `tts-1` accepts voice `ash`, `speed` and `mp3`;
   - the `tts-1` shutdown date.

   ChatGPT or the owner can read the pages. This sandbox can't.
3. **Merge a reviewed commit** setting `VOICE_PAID_APPROVAL` in `voice/paidApproval.mjs`:
   - `approved:true`, `approvalRef:'#81 <owner comment>'`, `approvedBy:'owner'`;
   - `expiresAt` **at or before 2026-12-10T20:00Z**, when the owner private test record (`acceptance.mjs`, #81 7390674693) expires, unless the owner extends it;
   - `capCents` ≤ 300;
   - `voice:'ash'`, `voiceVerified:true`, `voiceEvidence`;
   - `models:{transcribe:'whisper-1',moderation:'omni-moderation-latest',tts:'tts-1',teacher:'gpt-6-luna'}`;
   - `pricing:{'whisper-1':{transcriptionUsdPerMinute:0.006},'tts-1':{usdPerMillionChars:15},'gpt-6-luna':{inputUsdPerMillion:0.10,outputUsdPerMillion:0.50}}`;
   - `pricingEvidence`.
4. **Set Vercel Preview variables scoped to the one branch** (`activation/preview.env.template`):
   - the gate opt-in and the branch name;
   - `JEREMIAH_LIVE_PREVIEW_LOCALE=US`, `JEREMIAH_LIVE_VOICE_TTS_VOICE=ash`, `JEREMIAH_LIVE_VOICE_BUDGET_CENTS=100`;
   - `PILOT_MODEL_PRICING_JSON`, equal to the approval;
   - `JEREMIAH_OPENAI_MODEL_FAST=gpt-6-luna`.

   `OPENAI_API_KEY` is already set on Preview for `claude/modest-knuth-lie7ea` (#81 7391641551). It must be in the trial branch's scope too, and it should belong to a separate project with a hard budget.
5. **Run `node scripts/live-voice-activation-check.mjs --env-file <filled copy>`.** Expect exit 0.
6. **Deploy the branch preview.** On iPhone Safari, sign in with the owner passkey (enrol it first if needed; #117). Open `GET …/api/jeremiah/live-voice?action=status`, and expect `available:true`, `blockers:[]` and `models.ttsBilling:'input-characters'`.
7. **Trial on each device** (iPhone Safari, then desktop):
   - choose voice;
   - have at least 3 hands-free spoken turns, including one follow-up that depends on the previous answer;
   - interrupt Jeremiah once while he speaks;
   - tap **Copy trial report** and paste it into #81 with the follow-up judgement.

   Compare spend with the OpenAI dashboard.
8. **Kill switch:** unchanged (`ACTIVATION_CHECKLIST.md`). The fastest is to set the shared ledger's attempts key to the cap in Upstash.

## 5. What remains open

- **Facts:** provider facts in step 2 can't be verified from this sandbox.
- **Marin:** no enforceable bound exists on current documentation. It is reopened only by a documented per-request output limit, which `ttsClipBoundUsd` already turns into a bound, or by a different character-billed Marin-like provider (`STREAMING_TTS_PROVIDERS.md`).
- **Shutdown:** both OpenAI speech models shut down on 2027-01-06 (documentation-cited), so the bounded path is a trial path, not the long-term voice.
- **Device testing:** no real audio, iPhone or provider testing has been done. The latency figures and the trial report are measured only once the owner runs the trial.
