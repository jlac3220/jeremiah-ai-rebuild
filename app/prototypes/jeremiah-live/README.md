# Jeremiah Live — offline engineering foundation

Issue #91; isolated from approved PR #90. No application route, no microphone request on import, no OpenAI credentials or live API call. Run the dependency-free mock contract checks with `node app/prototypes/jeremiah-live/test-live.mjs` from repository root.

The session contract targets GPT-Live-1.1 via the documented unified WebRTC SDP exchange. Marin is a provisional audition voice, not a product decision. Only a trusted server can create the provider session; the browser receives an opaque server-owned session reference and SDP answer. The client supports a single user-initiated connection, startup timeout, graceful close and remote hangup fallback. Protocol events establish connection and final usage; captions are not evidence of audible speech. The local timer is NOT a financial enforcement boundary.

Before any paid or hosted trial:
- Implement authenticated adult owner-only exchange and server-side durable atomic budget/concurrency reservation, expiry watchdog and authenticated session hangup; reconcile provider usage and uncertain startup/close (no automatic retry).
- Connect client delegation on a trusted sideband to current standards-backed teaching service. Substantive doctrinal speech must await vetted backend results; evaluate actual grounded responses and interruptions; instructions alone are not a guarantee.
- Validate provider API availability, session config/event contract and storage/retention disclosures; no app recording or persistent transcript storage by default. Explicit microphone consent and visible mute/end; test cancellation/late grant, background, unload and disconnect.
- Add a separate preview-only owner screen using shared VoicePresence, actual audio activity and overlapping speech handling; test physical iPhone Safari and desktop. Keep assessment, independent recall, grades/progress and pilot untouched. Keep Ash fallback.
- First live session only after owner approval of actual budget and security review; active $0.05/min, standby $0.02/min plus backend charges. Use provider-confirmed usage; never claim a client timer is a hard spend cap.

Sources: https://developers.openai.com/api/docs/guides/live
https://developers.openai.com/api/docs/guides/voice-webrtc?api=live
https://developers.openai.com/api/reference/resources/live/methods/create
https://developers.openai.com/api/docs/guides/live-conversations
