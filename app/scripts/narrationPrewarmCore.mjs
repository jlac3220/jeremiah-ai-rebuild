// Logic for scripts/prewarm-narration.mjs, kept free of network and secrets so
// it can be tested with simulated storage and a simulated endpoint.
//
// An HTTP 200 from the narration endpoint does NOT prove a clip is saved: the
// endpoint can serve from memory or disk, and it ignores a failed Blob write.
// So storage itself is the only evidence (ChatGPT review on #160, 7625224744):
//  1. check every expected Blob path first; any storage error stops the run
//     before a single paid request (fail closed);
//  2. request only the verified misses, and only if the owner's ceiling on paid
//     requests (retries included) covers them;
//  3. check every requested clip in Blob again, independently of the response.

export const MIN_CLIP_BYTES = 1000;

const notFound = error => error?.name === "BlobNotFoundError" || error?.code === "not_found";

// head(path) resolves to {size, contentType} or throws BlobNotFoundError.
export async function inspectStorage(items, head) {
  const present = [], missing = [], invalid = [];
  for (const item of items) {
    let meta;
    try { meta = await head(item.path); }
    catch (error) {
      if (notFound(error)) { missing.push(item); continue; }
      return { ok: false, reason: "storage-inaccessible", detail: error?.name || "error", present, missing, invalid };
    }
    // A stored object the endpoint cannot play is not repairable by it either
    // (it writes with allowOverwrite:false), so it needs the owner, not a retry.
    if (Number(meta?.size) > MIN_CLIP_BYTES && /audio\/mpeg/.test(String(meta?.contentType))) present.push(item);
    else invalid.push(item);
  }
  return { ok: true, present, missing, invalid };
}

// fetchClip(text) resolves to {status, retryAfterSeconds?}; every call counts
// as one possibly paid request against maxPaidRequests.
export async function runPrewarm({ items, head, fetchClip, maxPaidRequests, log = () => {}, sleep = async () => {}, paceMs = 1500 }) {
  const report = { expected: items.length, presentBefore: 0, requested: 0, verifiedNew: [], notSaved: [], invalid: [] };
  const before = await inspectStorage(items, head);
  if (!before.ok) return { ok: false, reason: before.reason, detail: before.detail, ...report };
  report.presentBefore = before.present.length;
  report.invalid = before.invalid.map(i => i.n);
  log(`Blob: ${before.present.length} saved, ${before.missing.length} missing, ${before.invalid.length} unplayable.`);
  if (before.invalid.length) return { ok: false, reason: "invalid-stored-clip", ...report };
  if (!before.missing.length) return { ok: true, reason: "all-present", ...report };
  if (!Number.isInteger(maxPaidRequests) || maxPaidRequests < before.missing.length)
    return { ok: false, reason: "ceiling-below-misses", ...report };

  for (const item of before.missing) {
    for (;;) {
      if (report.requested >= maxPaidRequests) { log(`STOP ${item.n}: paid-request ceiling reached`); break; }
      report.requested++;
      let r;
      try { r = await fetchClip(item.text); } catch { r = { status: 0 }; }
      if (r.status === 200) { log(`SENT ${item.n}`); break; }
      if ((r.status === 429 || r.status === 503) && report.requested < maxPaidRequests) {
        const wait = Math.min(Number(r.retryAfterSeconds) || 60, 660) * 1000;
        log(`WAIT ${item.n}: HTTP ${r.status}, retrying in ${wait / 1000}s`); await sleep(wait); continue;
      }
      log(`FAIL ${item.n}: HTTP ${r.status}`); break;
    }
    await sleep(paceMs);
  }

  // Independent verification: only storage counts, never the response.
  const after = await inspectStorage(before.missing, head);
  if (!after.ok) return { ok: false, reason: "verification-inaccessible", detail: after.detail, ...report, notSaved: before.missing.map(i => i.n) };
  report.verifiedNew = after.present.map(i => i.n);
  report.notSaved = [...after.missing, ...after.invalid].map(i => i.n);
  return { ok: report.notSaved.length === 0, reason: report.notSaved.length ? "not-saved" : "saved", ...report };
}
