import {og1Only} from './pilotCapabilities.mjs';
import {withPilotService,pilotEnforced} from './pilotSecurity.mjs';
import {openAIRequest} from './openaiService.mjs';
import {isModelRetired} from './modelRetirement.mjs';
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ogLesson from "../src/core/classroom/content/OG_1_LESSON.js";
import { OG1_AUTHORED_NARRATION_TEXTS } from "../src/core/classroom/og1NarrationManifest.js";
import { OG1_PRACTICE_LINES } from "../src/core/practice/og1Practice.js";

// Since Dec 24 2026 the lesson and Practice play Jeremiah's own Cedar recordings
// (scripts/add-cedar-lines.mjs) and never ask this route. It stays, as it was, for the
// older pages that still do, until gpt-4o-mini-tts ends on Jan 6 2027.
// One narrator for every phone and computer. Never use the device's TTS voices.
// This Speech API model is a temporary generation backend; generated MP3s are
// cached as stable files so future voice-provider migrations do not change them.
export const NARRATOR = Object.freeze({
  model: "gpt-4o-mini-tts",
  voice: "ash",
  speed: 0.93,
  instructions:
    "You are Jeremiah, a warm, mature American male Bible teacher. " +
    "Use a deep, resonant, unhurried documentary narration with calm authority, " +
    "natural pauses, clear American English and carefully articulated KJV Scripture. " +
    "Avoid theatrical imitation, caricature, dramatic yelling, and any non-American accent.",
  version: "jeremiah-ash-v1",
});

// Keep this endpoint limited to the authored curriculum, not a public
// arbitrary-text TTS generator. Reading passages are derived from OG.1 content.
const AUTHORED_LINES = [
  "Hear, O Israel: The LORD our God is one LORD.",
  "Hear, O Israel. The LORD our God is one LORD. And thou shalt love the LORD thy God with all thine heart, and with all thy soul, and with all thy might.",
  "Before me there was no God formed, neither shall there be after me.",
  "Beside me there is no God.",
  "Neither shall there be after me.",
  "The LORD our God is one LORD.",
  "The Lord our God is one Lord.",
  "There is none other God but one.",
  "Hear, O Israel: The LORD our God is one LORD. In the wilderness Moses gives the confession to Israel.",
  "I am the first, and I am the last; and beside me there is no God. Isaiah chapter forty four, verse six.",
  "Jesus repeats the Shema. The apostles declare, there is none other God but one.",
  "Hear, O Israel; The Lord our God is one Lord. Mark chapter twelve, verse twenty-nine.",
  "Hear, O Israel.",
  "The Lord our God.",
  "Is one Lord.",
  "And thou shalt love the LORD thy God with all thine heart, and with all thy soul, and with all thy might.",
  "Hear, O Israel: The LORD our God is one LORD. Moses gives the confession to Israel.",
  "I am the first, and I am the last; and beside me there is no God. Isaiah, chapter forty four, verse six.",
  "There is none other God but one. First Corinthians, chapter eight, verse four.",
];

const allowedText = new Set([
  ...AUTHORED_LINES,
  // The player and allowlist import exactly the same authored scene manifest.
  ...OG1_AUTHORED_NARRATION_TEXTS,
  ...ogLesson.instructionalMoves.flatMap(move =>
    (move.scripture || []).map(verse => verse.text).filter(Boolean)
  ),
]);

// "Practice with Jeremiah" lines (prototype) are a fixed, finite list, but
// serving them would generate new paid Ash clips on first use. They stay off
// until the owner approves the clip list and cost cap and sets
// JEREMIAH_PRACTICE_NARRATION=true for that environment.
const practiceText = new Set(OG1_PRACTICE_LINES);
export const practiceNarrationEnabled = (env = process.env) => env.JEREMIAH_PRACTICE_NARRATION === "true";

export function isAllowedNarrationText(text, env = process.env) {
  if (typeof text !== "string" || text.length > 1200) return false;
  return allowedText.has(text) || (practiceNarrationEnabled(env) && practiceText.has(text));
}

// Auditions use the very same KJV verse and reading directions for fair comparison.
// The installed voice on the listener's device never affects the result.
const AUDITION_TEXT = "Hear, O Israel: The LORD our God is one LORD.";
const AUDITION_VOICES = new Set(["onyx", "cedar", "echo", "ash", "marin"]);

// Every narration string the shipped app may request (server/hisLines.mjs
// records them). Practice lines are included even
// while their env flag is off, because their committed clips use the same key.
export function authoredNarrationTexts() {
  return { lesson: [...allowedText], practice: [...practiceText] };
}

// Same key as the cache below and the older Ash recordings.
export function narrationCacheKey(text, voice = NARRATOR.voice) {
  return createHash("sha256").update(
    JSON.stringify([NARRATOR.version, NARRATOR.model, voice, NARRATOR.speed, NARRATOR.instructions, text])
  ).digest("hex");
}

// Asset protection (#81 7385780623). New audio is generated ONLY while the
// narrator model is in service and the owner has not frozen narration.
// Otherwise a cache miss serves no audio: the lesson keeps its on-screen
// text and shows "Audio is unavailable right now" (useLessonNarration), and
// cached / committed clips keep playing. There is no automatic re-voice,
// no substitute model and no substitute voice.
//   JEREMIAH_NARRATION_FROZEN=true   owner switch: serve cache only, now.
export function narrationGenerationBlocker(env = process.env, now = Date.now()) {
  if (env.JEREMIAH_NARRATION_FROZEN === "true") return "narration_frozen";
  if (isModelRetired(NARRATOR.model, now)) return "narrator_model_retired";
  return null;
}

const cacheDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".cache", "narration");
const pending = new Map();
const maxMemoryEntries = 100;
const memory = new Map();

function replyJson(res, status, error) {
  if(status===503||status===429)res.setHeader("Retry-After","60");
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify({ error }));
}

const isMp3=bytes=>bytes.length>1000&&((bytes[0]===73&&bytes[1]===68&&bytes[2]===51)||(bytes[0]===255&&(bytes[1]&224)===224));

async function getAudio(text, voice = NARRATOR.voice) {
  const key = narrationCacheKey(text, voice);
  if (memory.has(key)) return { bytes: memory.get(key), key };

  if (!pending.has(key)) {
    const task = (async () => {
      const filename = path.join(cacheDir, key + ".mp3");
      try {
        const saved = await readFile(filename);
        if(isMp3(saved)){memory.set(key,saved);return saved;}
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }

      // Across Vercel Function instances, keep narration stable in private Blob
      // rather than regenerating every authored MP3 after each cold start.
      let privateBlob=null;
      const audioPath='jeremiah-audio/'+key+'.mp3';
      if(process.env.VERCEL==='1' && (process.env.BLOB_READ_WRITE_TOKEN||process.env.VERCEL_OIDC_TOKEN)){
        try {
          privateBlob=await import('@vercel/blob');
          const saved=await privateBlob.get(audioPath,{access:'private',abortSignal:AbortSignal.timeout(4000)});
          if(saved?.stream) {
            const bytes=Buffer.from(await new Response(saved.stream).arrayBuffer());
            if(isMp3(bytes)) {
              memory.set(key,bytes);
              return bytes;
            }
          }
        } catch(error) {
          console.warn(JSON.stringify({event:'narration_cache_unavailable'}));
        }
      }

      const blocked = narrationGenerationBlocker();
      if (blocked) {
        const error = new Error("Narration audio is not available for this line.");
        error.statusCode = 503;
        error.code = blocked;
        throw error;
      }

      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) {
        const error = new Error("Server narration is not configured. Set OPENAI_API_KEY.");
        error.statusCode = 503;
        throw error;
      }

      const upstream = await openAIRequest("https://api.openai.com/v1/audio/speech", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: NARRATOR.model,
          voice,
          input: text,
          instructions: NARRATOR.instructions,
          speed: NARRATOR.speed,
          response_format: "mp3",
        }),
        signal: AbortSignal.timeout(45000),
      },{service:'narration'});

      if (!upstream.ok) {
        const error = new Error("Voice service unavailable. Check the OpenAI API key and account.");
        error.statusCode = 502;
        throw error;
      }
      const bytes = Buffer.from(await upstream.arrayBuffer());
      if (!isMp3(bytes) || bytes.length > 10_000_000 || !upstream.headers.get("content-type")?.includes("audio/mpeg")) {
        const error = new Error("Voice service returned invalid audio.");
        error.statusCode = 502;
        throw error;
      }
      try {
        await mkdir(cacheDir, { recursive: true });
        await writeFile(filename, bytes);
      } catch {
        // Read-only hosts can use the per-process cache instead.
      }
      if(privateBlob){
        try {
          await privateBlob.put(audioPath,bytes,{
            access:'private',contentType:'audio/mpeg',addRandomSuffix:false,allowOverwrite:false
          });
        } catch {
          // A parallel instance may have already stored this immutable clip.
        }
      }
      memory.set(key, bytes);
      if (memory.size > maxMemoryEntries) memory.delete(memory.keys().next().value);
      return bytes;
    })().finally(() => pending.delete(key));
    pending.set(key, task);
  }
  return { bytes: await pending.get(key), key };
}

async function handleNarrationApiUnchecked(req, res) {
  if (req.method !== "GET") {
    replyJson(res, 405, "Method not allowed");
    return;
  }
  const url = new URL(req.url || "/", "http://" + (req.headers.host || "localhost"));
  const text = url.searchParams.get("text") || "";
  const auditionVoice = url.searchParams.get("audition");
  if((pilotEnforced()||og1Only(req))&&auditionVoice!==null&&auditionVoice!==NARRATOR.voice){replyJson(res,400,"The pilot uses Jeremiah’s approved narrator.");return;}
  // Protect the voice selection: non-default voices are available ONLY for
  // this single public-domain audition sentence, never arbitrary input.
  if (auditionVoice !== null && (!AUDITION_VOICES.has(auditionVoice) || text !== AUDITION_TEXT)) {
    replyJson(res, 400, "That narration audition is not available.");
    return;
  }
  if (!isAllowedNarrationText(text)) {
    replyJson(res, 400, "This audio is not in the authored Jeremiah lesson.");
    return;
  }
  try {
    const { bytes, key } = await getAudio(text, auditionVoice || NARRATOR.voice);
    // A single cached MP3 is sent to every device. Browsers do not synthesize it.
    res.writeHead(200, {
      "Content-Type": "audio/mpeg",
      "X-Jeremiah-Narrator": NARRATOR.voice,
      "Content-Length": bytes.length,
      "Cache-Control": "private, max-age=86400",
      ETag: '"' + key + '"',
      "X-Content-Type-Options": "nosniff",
    });
    res.end(bytes);
  } catch (error) {
    console.error(JSON.stringify({event:"narration_unavailable",category:error?.code||"service_unavailable"}));
    replyJson(res, error?.statusCode || 503, "Narration is temporarily unavailable. You can keep reading and retry shortly.");
  }
}

export async function handleNarrationApi(req,res){return withPilotService(req,res,'narration',()=>handleNarrationApiUnchecked(req,res));}
