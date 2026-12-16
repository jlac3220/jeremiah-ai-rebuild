import { ROUTES } from '../../app/routes';
import { practiceEnabled } from '../../features/practice/practiceRoute';

// One visual vocabulary for every destination. The flame belongs in the
// Jeremiah wordmark and teaching identity, not as a mismatched nav icon.
export const NAV_ITEMS = [
  { id: ROUTES.HOME, label: 'Home', path: 'M3 10 12 3l9 7v10h-6v-6H9v6H3Z' },
  { id: ROUTES.CLASSROOM, label: 'Classroom', path: 'm2 8 10-5 10 5-10 5Zm4 3v6c4 3 8 3 12 0v-6M22 8v9' },
  { id: ROUTES.PROGRESS, label: 'Progress', path: 'M4 20V10m8 10V4m8 16v-7' },
  { id: ROUTES.PROFILE, label: 'Profile', path: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2' },
  { id: ROUTES.BIBLE_SUPPORT, label: 'Bible', path: 'M12 5v16M3 4c3-1 6-1 9 1 3-2 6-2 9-1v16c-3-1-6-1-9 1-3-2-6-2-9-1Z' },
  { id: ROUTES.ASK_JEREMIAH, label: 'Ask', path: 'M21 11.5c0 4.7-4 8.5-9 8.5-1.3 0-2.7-.3-3.8-.8L3 21l1.7-4.7A8.2 8.2 0 0 1 3 11.5C3 6.8 7 3 12 3s9 3.8 9 8.5ZM9.3 9.4c.1-1.4 1.3-2.3 2.7-2.3 1.5 0 2.7 1 2.7 2.4 0 1.8-2.7 2-2.7 3.9M12 16.6h.01' },
];
// Practice is a tab only in builds where the Practice route exists (preview
// builds, practiceRoute.js); production and the pilot never show it.
export const PRACTICE_NAV_ID = 'practice';
// Heart (owner, Dec 13 2026, "for now"): "Thy word have I hid in mine heart" (Ps 119:11).
const PRACTICE_ITEM = { id: PRACTICE_NAV_ID, label: 'Practice', path: 'M19.5 12.57 12 20l-7.5-7.43A5 5 0 1 1 12 6.01a5 5 0 1 1 7.5 6.56Z' };
export function navItems(withPractice = practiceEnabled()) {
  if (!withPractice) return NAV_ITEMS;
  const [home, classroom, , , bible, ask] = NAV_ITEMS;
  return [home, { ...classroom, label: 'Lessons' }, PRACTICE_ITEM, { ...ask, label: 'Ask Jeremiah' }, bible];
}
