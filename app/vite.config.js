import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { handleJeremiahApi } from "./server/apiHandler.mjs";
import { handleAskJeremiah } from "./server/askJeremiahHandler.mjs";
import { handleVisualDiscovery } from "./server/visualDiscoveryHandler.mjs";
import { handleBibleApi } from "./server/bibleHandler.mjs";
import { handleNarrationApi } from "./server/narrationHandler.mjs";
import { handlePilotFeedback } from "./server/pilotFeedbackHandler.mjs";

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
  Object.assign(process.env, env);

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

  return {
    define: {
      __OG1_BROWSER_SPEECH_DEFAULT__: JSON.stringify(browserSpeechByDefault),
      __CLASSROOM_TEST_ENTRY__: JSON.stringify(classroomTestEntry),
    },
    plugins: [react(), jeremiahApiPlugin()],
  };
});
