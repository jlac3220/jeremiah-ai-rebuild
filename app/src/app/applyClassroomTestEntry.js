// Applies the preview-only direct Classroom test entry on page load
// (see core/classroom/classroomTestEntry.js). Runs once, before Classroom
// renders, and only when ?classroomTest is on in a preview build.
import { ROUTES } from './routes';
import { getClassroomContentByStandardId } from '../core/classroom/content/classroomContentRegistry';
import { setActiveClassroomStandardId, setActiveClassroomSessionPreset } from '../core/classroom/classroomSessionData';
import { setClassroomEntryIntent, CLASSROOM_ENTRY_INTENTS } from '../core/classroom/classroomEntryIntent';
import { clearLearningState } from '../core/classroom/learningEngine';
import { CLASSROOM_TEST_PRESET, CLASSROOM_TEST_STANDARD_ID, consumeFreshRequest, readClassroomTestMode } from '../core/classroom/classroomTestEntry';

export function applyClassroomTestEntry(route, mode = readClassroomTestMode()) {
  if (!mode.enabled) return false;
  if (route !== ROUTES.CLASSROOM_LESSON) return true;
  const content = getClassroomContentByStandardId(CLASSROOM_TEST_STANDARD_ID);
  if (!content) return true;
  try {
    // Always the current OG.1 player; never a saved legacy-view choice, and
    // never counted as a pilot session.
    window.sessionStorage.removeItem('jeremiah-og1-classic');
    window.sessionStorage.removeItem('jeremiah-pilot-active');
  } catch { /* storage may be blocked */ }
  // Test mode is on, so this clears only the test namespace.
  if (mode.fresh) { clearLearningState(content, CLASSROOM_TEST_PRESET); consumeFreshRequest(); }
  setActiveClassroomStandardId(CLASSROOM_TEST_STANDARD_ID);
  setActiveClassroomSessionPreset(CLASSROOM_TEST_PRESET);
  setClassroomEntryIntent(CLASSROOM_ENTRY_INTENTS.DIRECT);
  return true;
}
