import {og1Only} from './server/pilotCapabilities.mjs';
import {handlePracticeTranscribe} from "./server/practiceTranscribeHandler.mjs";
import {handlePilotVerification} from './server/pilotVerificationHandler.mjs';
import {handlePilotAccess} from './server/pilotSecurity.mjs';
import {handlePilotReport} from './server/pilotReportHandler.mjs';
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleJeremiahApi } from "./server/apiHandler.mjs";
import { handleAskJeremiah } from "./server/askJeremiahHandler.mjs";
import { handleVisualDiscovery } from "./server/visualDiscoveryHandler.mjs";
import { handleBibleApi } from "./server/bibleHandler.mjs";
import { handleNarrationApi } from "./server/narrationHandler.mjs";
import { loadLocalEnv } from "./server/loadEnv.mjs";
import { handlePilotFeedback } from "./server/pilotFeedbackHandler.mjs";

await loadLocalEnv();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, "dist");
const port = Number(process.env.PORT || 4173);

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

async function serveFile(res, filePath) {
  const bytes = await readFile(filePath);
  res.statusCode = 200;
  res.setHeader("Content-Type", mimeTypes[path.extname(filePath)] || "application/octet-stream");
  res.end(bytes);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  if (url.pathname === "/api/jeremiah/teach") {
    await handleJeremiahApi(req, res);
    return;
  }

  if (url.pathname === "/api/visuals/discover") {
    await handleVisualDiscovery(req, res);
    return;
  }

  if (url.pathname === "/api/jeremiah/ask") {
    await handleAskJeremiah(req, res);
    return;
  }

  if (url.pathname === "/api/jeremiah/narration") {
    await handleNarrationApi(req, res);
    return;
  }

  if(url.pathname==='/voice-audition.html'&&og1Only(req)){res.writeHead(303,{Location:'/#pilot','Cache-Control':'no-store'});res.end();return;}
  if(url.pathname==="/api/pilot/verify"){await handlePilotVerification(req,res);return;}
  if(url.pathname==="/api/pilot/access"){await handlePilotAccess(req,res);return;}
  if(url.pathname==="/api/pilot/report"){await handlePilotReport(req,res);return;}
  if (url.pathname === "/api/pilot/feedback") {
    await handlePilotFeedback(req, res);
    return;
  }

  if(url.pathname==="/api/practice/transcribe"){await handlePracticeTranscribe(req,res);return;}

  if (url.pathname === "/api/bible/chapter") {
    await handleBibleApi(req, res);
    return;
  }

  try {
    const requested = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    const candidate = path.normalize(path.join(distDir, requested));

    if (!candidate.startsWith(distDir)) {
      res.statusCode = 403;
      res.end("Forbidden");
      return;
    }

    try {
      const info = await stat(candidate);
      if (info.isFile()) {
        await serveFile(res, candidate);
        return;
      }
    } catch {
      // SPA fallback below.
    }

    await serveFile(res, path.join(distDir, "index.html"));
  } catch (error) {
    res.statusCode = 500;
    res.end(error?.message || "Server error");
  }
});

server.listen(port, () => {
  console.log(`Jeremiah.app listening on http://localhost:${port}`);
});
