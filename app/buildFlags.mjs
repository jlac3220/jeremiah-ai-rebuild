// Build-time feature gates, computed from the build environment only.
// Kept pure (no Vite import) so the gates are unit-tested directly
// (scripts/test-communication-engine.mjs).
export function buildFlags(env = {}) {
  // Browser speech (Apple on iPhone) is on by default only in Vercel preview
  // builds, or where VITE_OG1_BROWSER_SPEECH=true; production stays off.
  const browserSpeechByDefault =
    env.VITE_OG1_BROWSER_SPEECH === "true" || env.VERCEL_ENV === "preview";

  // Direct Classroom test entry (?classroomTest=1#lesson) exists only in Vercel
  // preview builds of the full app, or a local VITE_CLASSROOM_TEST_ENTRY=true
  // opt-in. Never in production or in the standalone pilot build.
  const classroomTestEntry =
    env.VERCEL_ENV !== "production" &&
    env.VITE_OG1_EVALUATION !== "true" &&
    (env.VERCEL_ENV === "preview" || env.VITE_CLASSROOM_TEST_ENTRY === "true");

  // Classroom discussion voice (?discussionVoice=1) has its own gate,
  // independent of browser speech (Codex #81 7358541243, finding 3): a
  // production build with VITE_OG1_BROWSER_SPEECH=true must not enable it.
  // Vercel preview builds, or an explicit local VITE_DISCUSSION_VOICE_PREVIEW
  // opt-in; never production and never the standalone pilot build.
  const discussionVoicePreview =
    env.VERCEL_ENV !== "production" &&
    env.VITE_OG1_EVALUATION !== "true" &&
    (env.VERCEL_ENV === "preview" || env.VITE_DISCUSSION_VOICE_PREVIEW === "true");

  // Lesson signature presentation (lesson visual flow, owner #70 7358817616).
  // Presentation-only (no paid service). On everywhere, including production
  // and the pilot, so invited reviewers see the lesson as the app shows it
  // (owner, Dec 16 2026). VITE_LESSON_SIGNATURE_PREVIEW=false turns it off.
  const lessonSignaturePreview = env.VITE_LESSON_SIGNATURE_PREVIEW !== "false";

  // Jeremiah Live mock owner screen (#live-mock, issue #91): mock transport
  // only, no microphone/network. Same gate shape; never production, never the
  // standalone pilot build.
  // Live everywhere (owner, Dec 16 2026, #181): VITE_LIVE_EVERYWHERE=owner
  // also builds the Live screens into production. The server still serves Live
  // to the owner only; on the pilot the button shows only for the owner.
  const liveMockPreview =
    (env.VITE_LIVE_EVERYWHERE === "owner" && env.VITE_OG1_EVALUATION !== "true") || (
    env.VERCEL_ENV !== "production" &&
    env.VITE_OG1_EVALUATION !== "true" &&
    (env.VERCEL_ENV === "preview" || env.VITE_LIVE_MOCK_PREVIEW === "true"));

  return { browserSpeechByDefault, classroomTestEntry, discussionVoicePreview, lessonSignaturePreview, liveMockPreview };
}
