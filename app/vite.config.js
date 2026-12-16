import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { handleJeremiahApi } from "./server/apiHandler.mjs";
import { handleAskJeremiah } from "./server/askJeremiahHandler.mjs";
import { handleVisualDiscovery } from "./server/visualDiscoveryHandler.mjs";
import { handleBibleApi } from "./server/bibleHandler.mjs";
import { handleNarrationApi } from "./server/narrationHandler.mjs";
import { handlePilotFeedback } from "./server/pilotFeedbackHandler.mjs";
import { buildFlags } from "./buildFlags.mjs";

function jeremiahApiPlugin() {
  return {
    name: "jeremiah-api",
    configureServer(server) {
      server.middlewares.use("/api/jeremiah/teach", (req, res) => {
        void handleJeremiahApi(req, res);
      });
      server.middlewares.use("/api/visuals/discover", (req, res) => {
        void handleVisualDiscovery(req, res);
      });
      server.middlewares.use("/api/jeremiah/ask", (req, res) => {
        void handleAskJeremiah(req, res);
      });
      server.middlewares.use("/api/jeremiah/narration", (req, res) => {
        void handleNarrationApi(req, res);
      });
      server.middlewares.use("/api/pilot/feedback", (req, res) => {
        void handlePilotFeedback(req, res);
      });
      server.middlewares.use("/api/practice/transcribe", (req, res) => {
        void import("./server/practiceTranscribeHandler.mjs").then(m=>m.handlePracticeTranscribe(req, res));
      });
      server.middlewares.use("/api/bible/chapter", (req, res) => {
        void handleBibleApi(req, res);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  // One app (owner, Dec 16 2026): Practice and its navigation are on in every
  // full-app build, production included. Never in the standalone pilot build
  // (and the pilot host never shows it: App.jsx). VITE_PRACTICE_WITH_JEREMIAH=false
  // turns it off.
  if (env.VITE_OG1_EVALUATION !== 'true' && env.VITE_PRACTICE_WITH_JEREMIAH !== 'false') {
    env.VITE_PRACTICE_WITH_JEREMIAH = 'true';
  }
  Object.assign(process.env, env);

  const { browserSpeechByDefault, classroomTestEntry, discussionVoicePreview, lessonSignaturePreview, liveMockPreview } = buildFlags(env);

  return {
    define: {
      'import.meta.env.VITE_PRACTICE_WITH_JEREMIAH': JSON.stringify(env.VITE_PRACTICE_WITH_JEREMIAH),
      __OG1_BROWSER_SPEECH_DEFAULT__: JSON.stringify(browserSpeechByDefault),
      __CLASSROOM_TEST_ENTRY__: JSON.stringify(classroomTestEntry),
      __DISCUSSION_VOICE_PREVIEW__: JSON.stringify(discussionVoicePreview),
      __LESSON_SIGNATURE_PREVIEW__: JSON.stringify(lessonSignaturePreview),
      __LIVE_MOCK_PREVIEW__: JSON.stringify(liveMockPreview),
    },
    plugins: [react(), jeremiahApiPlugin()],
  };
});
