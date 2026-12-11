// Save every authored OG.1 narration clip to private Blob before the current
// speech model retires on Jan 6, 2027 (OpenAI deprecations page, verified in
// #69 7440010198). After that date a clip that is not already saved cannot be
// generated, so the learner would get no narration for that line.
//
// It only requests the deployed narration endpoint, exactly as the lesson
// player does. A clip already in Blob costs nothing. A missing clip is
// generated once (one paid speech call, under the pilot's existing daily and
// monthly limits) and stored permanently by the endpoint itself.
//
//   node scripts/prewarm-narration.mjs                 list the clips, no network
//   node scripts/prewarm-narration.mjs --live --base https://pilot.jeremiah.app --confirm-paid
//
// --live needs --confirm-paid because a missing clip is a paid call. Run it only
// with the owner's approval. It needs no secrets: it uses the pilot link session.
import { listAuthoredNarrationTexts, NARRATOR } from "../server/narrationHandler.mjs";

const RETIRES_AT = Date.parse("2027-01-06T00:00:00Z");
const args = process.argv.slice(2);
const flag = name => args.includes(name);
const value = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const texts = listAuthoredNarrationTexts();
console.log(`${texts.length} authored narration clips, voice "${NARRATOR.voice}", model ${NARRATOR.model}.`);

if (!flag("--live")) {
  texts.forEach((t, i) => console.log(String(i + 1).padStart(2) + ". " + t.slice(0, 90) + (t.length > 90 ? "…" : "")));
  console.log("\nDry run only. Add --live --base <url> --confirm-paid to save them to Blob.");
  process.exit(0);
}

const base = value("--base");
if (!base || !/^https:\/\/[a-z0-9.-]+$/i.test(base)) { console.error("--base must be an https origin, e.g. https://pilot.jeremiah.app"); process.exit(2); }
if (!flag("--confirm-paid")) { console.error("Refusing: a missing clip is a paid speech call. Add --confirm-paid once the owner approves."); process.exit(2); }
if (Date.now() >= RETIRES_AT) { console.error("The speech model has retired; missing clips can no longer be generated."); process.exit(2); }

// The pilot issues an anonymous link session on GET /api/pilot/access.
const access = await fetch(base + "/api/pilot/access", { signal: AbortSignal.timeout(15000) });
const cookie = (access.headers.get("set-cookie") || "").split(";")[0];
const state = access.ok ? await access.json().catch(() => null) : null;
if (!state?.authenticated || !cookie) { console.error(`No pilot session (HTTP ${access.status}, mode ${state?.mode ?? "unknown"}). Is the pilot link open?`); process.exit(1); }

const results = { saved: 0, failed: [] };
for (const [i, text] of texts.entries()) {
  let attempt = 0;
  for (;;) {
    const r = await fetch(base + "/api/jeremiah/narration?text=" + encodeURIComponent(text), {
      headers: { cookie, "sec-fetch-site": "same-origin" }, signal: AbortSignal.timeout(60000),
    });
    const bytes = r.ok ? (await r.arrayBuffer()).byteLength : 0;
    if (r.ok && r.headers.get("content-type")?.includes("audio/mpeg") && bytes > 1000) {
      results.saved++; console.log(`OK   ${i + 1}/${texts.length} (${bytes} bytes)`); break;
    }
    // Rate limits reset in 10 minutes; wait once or twice rather than fail.
    if ((r.status === 429 || r.status === 503) && attempt < 2) {
      const wait = Math.min(Number(r.headers.get("retry-after")) || 60, 660) * 1000;
      console.log(`WAIT ${i + 1}/${texts.length}: HTTP ${r.status}, retrying in ${wait / 1000}s`); attempt++; await sleep(wait); continue;
    }
    results.failed.push({ n: i + 1, status: r.status, text: text.slice(0, 60) });
    console.log(`FAIL ${i + 1}/${texts.length}: HTTP ${r.status}`); break;
  }
  await sleep(1500); // Stay well under the per-IP request limit.
}
console.log(`\nSaved or confirmed: ${results.saved}/${texts.length}.`);
if (results.failed.length) { console.log("Not saved:", JSON.stringify(results.failed, null, 1)); process.exit(1); }
