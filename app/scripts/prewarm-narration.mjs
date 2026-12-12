// Save every authored OG.1 narration clip to private Blob before the current
// speech model retires on Jan 6, 2027 (OpenAI deprecations page, verified in
// #69 7440010198). After that date a clip that is not already saved cannot be
// generated, so the learner would get no narration for that line.
//
//   node scripts/prewarm-narration.mjs            list the clips and their Blob paths; no network
//   node scripts/prewarm-narration.mjs --check    free: report which clips are in Blob
//   node scripts/prewarm-narration.mjs --live --base https://pilot.jeremiah.app --max-paid <N>
//
// --check and --live read storage directly and need the pilot's Blob read token
// in the local shell (BLOB_READ_WRITE_TOKEN). Nothing is changed on Vercel.
// --live requests ONLY the clips verified missing, through the deployed
// endpoint (the same path the lesson player uses), and makes at most N requests
// in total, retries included; it refuses to start if N is below the number of
// misses. Afterwards every requested clip is checked in Blob again: a 200 from
// the endpoint is not treated as proof. Run --live only with the owner's approval.
import { head } from "@vercel/blob";
import { listAuthoredNarrationTexts, narrationBlobPath, NARRATOR } from "../server/narrationHandler.mjs";
import { runPrewarm, inspectStorage } from "./narrationPrewarmCore.mjs";

const RETIRES_AT = Date.parse("2027-01-06T00:00:00Z");
const args = process.argv.slice(2);
const flag = name => args.includes(name);
const value = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const items = listAuthoredNarrationTexts().map((text, i) => ({ n: i + 1, text, path: narrationBlobPath(text) }));
console.log(`${items.length} authored narration clips, voice "${NARRATOR.voice}", model ${NARRATOR.model}.`);

if (!flag("--live") && !flag("--check")) {
  items.forEach(i => console.log(String(i.n).padStart(2) + ". " + i.path.slice(15, 27) + "…  " + i.text.slice(0, 70) + (i.text.length > 70 ? "…" : "")));
  console.log("\nDry run only. --check reports what is in Blob; --live --base <url> --max-paid <N> saves the misses.");
  process.exit(0);
}

const token = process.env.BLOB_READ_WRITE_TOKEN;
if (!token) { console.error("Refusing: BLOB_READ_WRITE_TOKEN is not set, so storage cannot be checked. Nothing was requested."); process.exit(2); }
const blobHead = path => head(path, { token, abortSignal: AbortSignal.timeout(10000) });

if (flag("--check")) {
  const r = await inspectStorage(items, blobHead);
  if (!r.ok) { console.error(`Storage could not be read (${r.detail}). Nothing is known about the remaining clips.`); process.exit(2); }
  console.log(`Saved: ${r.present.length}/${items.length}. Missing: ${r.missing.map(i => i.n).join(", ") || "none"}. Unplayable: ${r.invalid.map(i => i.n).join(", ") || "none"}.`);
  process.exit(r.missing.length || r.invalid.length ? 1 : 0);
}

const base = value("--base");
if (!base || !/^https:\/\/[a-z0-9.-]+$/i.test(base)) { console.error("--base must be an https origin, e.g. https://pilot.jeremiah.app"); process.exit(2); }
const maxPaid = Number(value("--max-paid"));
if (!Number.isInteger(maxPaid) || maxPaid < 1 || maxPaid > 100) { console.error("Refusing: --max-paid <N> (1–100) is required. It caps paid requests, retries included."); process.exit(2); }
if (Date.now() >= RETIRES_AT) { console.error("The speech model has retired; missing clips can no longer be generated."); process.exit(2); }

let cookie = null;
async function fetchClip(text) {
  if (!cookie) {
    // The pilot issues an anonymous link session on GET /api/pilot/access.
    const access = await fetch(base + "/api/pilot/access", { signal: AbortSignal.timeout(15000) });
    const state = access.ok ? await access.json().catch(() => null) : null;
    cookie = state?.authenticated ? (access.headers.get("set-cookie") || "").split(";")[0] || null : null;
    if (!cookie) return { status: 0 };
  }
  const r = await fetch(base + "/api/jeremiah/narration?text=" + encodeURIComponent(text), {
    headers: { cookie, "sec-fetch-site": "same-origin" }, signal: AbortSignal.timeout(60000),
  });
  await r.arrayBuffer().catch(() => null);
  return { status: r.status, retryAfterSeconds: r.headers.get("retry-after") };
}

const report = await runPrewarm({ items, head: blobHead, fetchClip, maxPaidRequests: maxPaid, log: console.log, sleep });
console.log("\n" + JSON.stringify(report, null, 1));
process.exit(report.ok ? 0 : report.reason === "storage-inaccessible" || report.reason === "ceiling-below-misses" ? 2 : 1);
