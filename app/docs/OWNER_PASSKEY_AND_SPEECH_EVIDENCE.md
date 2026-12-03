# Owner passkey bootstrap and controlled-speech evidence (#81 7392317926)

Scope: follow-up on draft PR #117 (`claude/modest-knuth-e0frkw`). No provider calls, no paid-approval change, no settings changed.

## 1. Owner-specific enrollment grant (replaces first-visitor enrollment)

**Before (`d36851a`):** the first device to reach the preview inside the 48 h window became the owner. ChatGPT's review correctly rejected this: user verification proves control of *a* device, not that it is the owner's.

**Now:** enrollment has two steps, and the second step is owner-specific.

1. **Stage (any device that reaches the preview).** It creates a passkey with user verification. The server stores it as **pending** (24 h TTL, at most 5 per day) and returns its **public-key fingerprint** (128-bit SHA-256 prefix, `xxxx-xxxx-…`). Staging grants **nothing**: no cookie, no session, no Talk.
2. **Grant (owner only, one time).** The owner copies the fingerprint shown on *their own* device into the Vercel Preview variable `JEREMIAH_OWNER_PASSKEY_APPROVED_FINGERPRINT` (scoped to this branch) and redeploys. On the next "Verify it's you", one Redis script promotes that pending key, and only that key. It does this once, only while `JEREMIAH_OWNER_PASSKEY_ENROLL_UNTIL` is still open, and never if the fingerprint is tombstoned.

The fingerprint is a hash of a **public** key. It is not a password, not a bearer secret, and harmless if seen in chat, because it unlocks nothing without the private key on the owner's device. No reusable password is created and no secret goes through GitHub or chat.

### Threat model

| Threat | Outcome |
|---|---|
| Visitor with preview access enrolls first | Their key stays pending forever. Approval names the owner's fingerprint, so theirs never activates (test: *first-visitor bootstrap is closed*; browser: *non-matching fingerprint activates nothing*). |
| Attacker stages a key whose fingerprint matches the owner's | Requires a 128-bit SHA-256 prefix collision. Infeasible. |
| Attacker stages the owner's **public** key (attestation `none`) | It may activate, but login still needs a signature from the owner's private key. No gain. |
| Pending flood (denial of service) | At most 5 per day, then `too-many-pending`. **Fails closed**: the owner waits or an admin clears Redis. Never fails open. |
| Approval set but window expired | Nothing activates (test). |
| Malformed approval value | Ignored. Must be exactly 32 hex digits after removing spaces and dashes. |
| Revoked passkey re-activated by the old approval | Revocation tombstones the fingerprint in the same script that deletes it. Activation checks the tombstone (tests on memory and real Redis). |
| Login racing revocation writes the credential back | The counter update is a Lua compare-and-set on credential id. It returns 0 when the credential is gone or replaced, and login then fails (`not-enrolled`). Tested with an injected revoke between read and write, and on real Redis. |
| Cloned authenticator | Strictly increasing counter, enforced inside the same compare-and-set. |
| Social engineering: owner is tricked into approving someone else's fingerprint | Residual risk. The UI says to copy the fingerprint shown on *this* device. Documented, not eliminated. |
| Someone else has write access to Vercel project variables | Residual. Owner identity here rests on Vercel project-settings access. If anyone besides the owner can edit Preview variables, they could approve their own key. **Owner should confirm the team membership.** |

Unchanged: relying-party and origin binding to the branch URL, single-use 5-minute challenges (GETDEL), required user verification, same-origin POST, HttpOnly/Secure/SameSite=Strict 8 h cookie, branch-scoped server-generated secret, never in production or pilot.

### Revocation
`POST ?action=passkey-revoke` needs a valid owner passkey session. It tombstones the fingerprint and deletes the credential atomically. A new device then needs a new fingerprint approval.

## 2. Controlled speech after `gpt-4o-mini-tts`

**Source caveat:** developers.openai.com and platform.openai.com could not be reached from this sandbox (DNS `ENOTFOUND`). The quotes below come from search-engine snippets of those official pages. Re-check them on the live pages before any approval.

| Fact | Source | Status |
|---|---|---|
| `gpt-4o-mini-tts` (all snapshots) shuts down **Jan 6, 2027**. The Speech API reference says tts-1, tts-1-hd and gpt-4o-mini-tts "are deprecated and scheduled to shut down on January 6, 2027" | /api/docs/deprecations; /api/reference/resources/audio/subresources/speech/methods/create | Agrees with ChatGPT |
| Recommended replacement `gpt-realtime-2.1-mini` is **not supported on `/v1/audio/speech`**; it runs on the Realtime API only | /api/docs/guides/text-to-speech; model page | Snippet |
| `gpt-4o-mini-tts`: "maximum number of input tokens is 2000"; **no output maximum documented** | /api/docs/models/gpt-4o-mini-tts | Agrees with ChatGPT. No bound invented |
| Realtime per-response cap: `max_response_output_tokens` (session) / `max_output_tokens` (response), integer 1–4096 or `"inf"` (default `"inf"`) | realtime sessions create; client events | Snippet. **Enforceable** |
| Realtime audio token rate: assistant audio "1 token per 50ms" (20 tokens/s) | /api/docs/guides/realtime-costs | Snippet |
| `gpt-realtime-2.1-mini` audio output $20.00 / 1M tokens (text in $0.60) | model page | Snippet |
| `gpt-realtime-mini` shuts down Jan 20, 2027 | deprecations | Snippet |
| Realtime can be made to speak **exact** server-approved text | — | **NOT FOUND** in official docs |
| Voice `marin` on `gpt-realtime-2.1-mini` | — | **NOT FOUND** in official docs (third-party listing only) |

**Derived bound (arithmetic, not a documented figure):** with `max_output_tokens=4096`, audio output is at most 4096 × $20 / 1M = **$0.082 per response**, or about 205 s of audio. A 60-word reply at ≈150 wpm is ≈24 s ≈ 480 tokens. A cap of 600 would bound it at **$0.012**, plus text input.

**Assessment (no candidate selected, no code changed for the provider):**
- A cost cap is enforceable on Realtime, which closes the "no output bound" gap that `gpt-4o-mini-tts` leaves open.
- **The blocking gap is fidelity.** Realtime is a conversational generator. No official doc found guarantees that it speaks exactly the server-authorized text. Our safety design depends on that: TTS receives only text redeemed by the speech channel. Using Realtime would need a **post-audio check**: transcribe the generated audio and compare it to the authorized text, withholding playback on mismatch. That check adds latency and cost and must itself be reviewed.
- Recommendation: keep `gpt-4o-mini-tts` only as a **dated owner-test dependency (must end before Jan 6, 2027)**, not long-term. Before any Realtime integration, ChatGPT/Codex should confirm three things on the live docs: (a) a documented verbatim / out-of-band text-to-speech mode on Realtime, (b) `marin` availability, (c) the exact cap parameter name for the chosen interface. Any long-term candidate needs the post-audio fidelity check above.
