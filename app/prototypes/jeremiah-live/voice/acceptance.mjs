// Independent safety acceptance record for the Jeremiah Live voice preview
// (assignment #81 7383683310; owner decision #70 7382804638: "Independent
// acceptance tests before release").
//
// This is a COMMITTED record, deliberately not an environment variable: it
// can only change through a reviewed commit that names the reviewer and the
// evidence. While it is false, the voice pipeline and route refuse every
// session, whatever the deployment settings say.
export const VOICE_SAFETY_ACCEPTANCE=Object.freeze({
 independentSafetyAcceptance:false,
 reviewer:null,
 evidence:null,
 scope:'owner-only adult voice preview, corpus live-corpus-2026-12-03.1 (OG.1.1.18)',
 pending:'Codex independent safety acceptance of #96 + this slice, including real-model classification on synthetic adult prompts',
});
