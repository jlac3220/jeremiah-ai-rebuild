// Offline checks for the narration pre-warm (#160). Simulated storage and a
// simulated endpoint only: no network, no secrets, no paid call.
import assert from "node:assert/strict";
import { runPrewarm, inspectStorage } from "./narrationPrewarmCore.mjs";
import { listAuthoredNarrationTexts, narrationBlobPath } from "../server/narrationHandler.mjs";

const texts = listAuthoredNarrationTexts();
const items = texts.map((text, i) => ({ n: i + 1, text, path: narrationBlobPath(text) }));
assert.equal(items.length, 43, "The #71 inventory lists 43 clips");
assert.equal(new Set(items.map(i => i.path)).size, 43, "Every clip has its own Blob path");
for (const i of items) assert.match(i.path, /^jeremiah-audio\/[0-9a-f]{64}\.mp3$/);

const notFound = () => Object.assign(new Error("not found"), { name: "BlobNotFoundError" });
const clip = { size: 24000, contentType: "audio/mpeg" };
// A simulated store. `endpoint` models the deployed narration route: it answers
// 200 with playable audio, and stores the clip only when `writes` is true.
function rig({ stored = new Set(), writes = true, headError = null, respond = () => 200 } = {}) {
  const requests = [];
  return {
    stored, requests,
    head: async path => { if (headError) throw headError; if (stored.has(path)) return clip; throw notFound(); },
    fetchClip: async text => {
      requests.push(text);
      const status = respond(text, requests.length);
      if (status === 200 && writes) stored.add(narrationBlobPath(text));
      return { status };
    },
  };
}
const run = (r, maxPaidRequests) => runPrewarm({ items, head: r.head, fetchClip: r.fetchClip, maxPaidRequests });

// 1. Everything already saved: zero requests, success.
{
  const r = rig({ stored: new Set(items.map(i => i.path)) });
  const out = await run(r, 50);
  assert.equal(out.ok, true); assert.equal(out.reason, "all-present");
  assert.equal(r.requests.length, 0, "No generation when every clip is in Blob");
}

// 2. The endpoint returns playable audio but the Blob write fails: NOT saved.
{
  const r = rig({ stored: new Set(items.slice(3).map(i => i.path)), writes: false });
  const out = await run(r, 10);
  assert.equal(out.ok, false); assert.equal(out.reason, "not-saved");
  assert.deepEqual(out.notSaved, [1, 2, 3], "A 200 response is not proof of storage");
  assert.equal(r.requests.length, 3, "Only the verified misses are requested");
}

// 3. Only misses are requested, and each is verified in Blob afterwards.
{
  const r = rig({ stored: new Set(items.filter(i => i.n % 10).map(i => i.path)) });
  const out = await run(r, 10);
  assert.equal(out.ok, true); assert.equal(out.reason, "saved");
  assert.deepEqual(out.verifiedNew, [10, 20, 30, 40]);
  assert.deepEqual(r.requests, [items[9].text, items[19].text, items[29].text, items[39].text]);
}

// 4. Storage cannot be read: stop before any request.
{
  const r = rig({ headError: Object.assign(new Error("denied"), { name: "BlobAccessError" }) });
  const out = await run(r, 50);
  assert.equal(out.ok, false); assert.equal(out.reason, "storage-inaccessible");
  assert.equal(r.requests.length, 0);
}

// 5. Ceiling below the misses: refuse before any request.
{
  const r = rig({ stored: new Set(items.slice(5).map(i => i.path)) });
  const out = await run(r, 4);
  assert.equal(out.reason, "ceiling-below-misses"); assert.equal(r.requests.length, 0);
  assert.equal((await run(r, undefined)).reason, "ceiling-below-misses");
}

// 6. Retries count against the ceiling, which is never exceeded.
{
  const r = rig({ stored: new Set(items.slice(2).map(i => i.path)), respond: () => 429 });
  const out = await run(r, 3);
  assert.equal(r.requests.length, 3, "Total requests, retries included, stay within --max-paid");
  assert.equal(out.ok, false); assert.deepEqual(out.notSaved, [1, 2]);
}

// 7. A stored object that cannot be played is reported, not overwritten.
{
  const stored = new Set(items.map(i => i.path));
  const head = async path => path === items[0].path ? { size: 12, contentType: "application/json" } : clip;
  const requests = [];
  const out = await runPrewarm({ items, head, fetchClip: async t => { requests.push(t); return { status: 200 }; }, maxPaidRequests: 50 });
  assert.equal(out.reason, "invalid-stored-clip"); assert.deepEqual(out.invalid, [1]); assert.equal(requests.length, 0);
  assert.equal(stored.size, 43);
}

// 8. inspectStorage alone (the free --check mode) makes no request.
{
  const r = rig({ stored: new Set([items[0].path]) });
  const out = await inspectStorage(items, r.head);
  assert.equal(out.present.length, 1); assert.equal(out.missing.length, 42); assert.equal(r.requests.length, 0);
}

console.log("PASS: narration pre-warm trusts only Blob, requests only misses within the ceiling, and fails closed.");
