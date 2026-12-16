// Preview-only direct Classroom test entry (owner direction #70 7357691194:
// "I'd rather not work through the pilot as we are testing.").
//
//   /?classroomTest=1#lesson      open (or resume) the current OG.1 lesson
//   /?classroomTest=fresh#lesson  start a clean test run
//   /?classroomTest=0             leave test mode for this tab
//
// It selects OG.1.LESSON.18 and the new OG.1 player without the pilot landing,
// profile questions or survey. It is ignored entirely unless the build is a
// preview build (Vercel VERCEL_ENV=preview, or an explicit local opt-in), and
// always on the pilot host and in the standalone pilot build.
//
// Test runs never touch real learning state: progress is saved under its own
// storage namespace, pilot milestones are not recorded and the survey does
// not submit. Authentication, deployment protection and grading are unchanged.

export const CLASSROOM_TEST_PARAM = "classroomTest";
export const CLASSROOM_TEST_SESSION_KEY = "jeremiah.classroom.test-entry";
export const CLASSROOM_TEST_STANDARD_ID = "OG.1.LESSON.18";
export const CLASSROOM_TEST_PRESET = "direct";
export const CLASSROOM_TEST_STORAGE_NAMESPACE = "classroom-test";
const PILOT_HOST = "pilot.jeremiah.app";

/* global __CLASSROOM_TEST_ENTRY__ */
export const CLASSROOM_TEST_BUILD =
  typeof __CLASSROOM_TEST_ENTRY__ !== "undefined" && __CLASSROOM_TEST_ENTRY__ === true;

const browser = () => typeof window !== "undefined";
// Some browsers throw on the storage getter itself when storage is blocked.
const tabSession = () => { try { return window.sessionStorage ?? null; } catch { return null; } };
const hostOk = (hostname) => String(hostname || "").toLowerCase().replace(/\.$/, "") !== PILOT_HOST;

// Reads the flag. `?classroomTest=1|fresh` turns test mode on for this tab,
// `?classroomTest=0` turns it off; otherwise the tab keeps its earlier choice.
// Returns { enabled, fresh }.
export function readClassroomTestMode({
  search = browser() ? window.location?.search ?? "" : "",
  hostname = browser() ? window.location?.hostname ?? "" : "",
  session = browser() ? tabSession() : null,
  testBuild = CLASSROOM_TEST_BUILD,
} = {}) {
  if (!testBuild || !hostOk(hostname)) return { enabled: false, fresh: false };
  let param = null;
  try { param = new URLSearchParams(search).get(CLASSROOM_TEST_PARAM); } catch { /* ignore */ }
  try {
    if (param === "1" || param === "fresh") {
      session?.setItem(CLASSROOM_TEST_SESSION_KEY, "1");
      return { enabled: true, fresh: param === "fresh" };
    }
    if (param === "0") { session?.removeItem(CLASSROOM_TEST_SESSION_KEY); return { enabled: false, fresh: false }; }
    return { enabled: session?.getItem(CLASSROOM_TEST_SESSION_KEY) === "1", fresh: false };
  } catch {
    return { enabled: param === "1" || param === "fresh", fresh: param === "fresh" };
  }
}

export function classroomTestActive(options) {
  return readClassroomTestMode(options).enabled;
}

// Storage key prefix for learning state. Real learners keep the existing
// prefix; a test tab writes beside it, never over it.
export function learningStoragePrefix(base, active = classroomTestActive()) {
  return active ? `${base}:${CLASSROOM_TEST_STORAGE_NAMESPACE}` : base;
}

// Remove the `fresh` request from the address bar once it has been applied,
// so a reload resumes the test run instead of wiping it again.
export function consumeFreshRequest() {
  if (!browser()) return;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get(CLASSROOM_TEST_PARAM) !== "fresh") return;
    url.searchParams.set(CLASSROOM_TEST_PARAM, "1");
    window.history.replaceState(window.history.state, "", url.toString());
  } catch { /* ignore */ }
}
