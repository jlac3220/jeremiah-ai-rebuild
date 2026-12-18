import { ROUTES } from '../../app/routes';
import { practiceEnabled } from '../../features/practice/practiceRoute';

export const LESSON_ICON = 'M2 7 12 2l10 5-10 5ZM6 10l-4 2 10 5 10-5-4-2M6 15l-4 2 10 5 10-5-4-2';
export const PRACTICE_ICON = 'M20.8 9a9.5 9.5 0 1 1-5.9-6M16.9 12a5.6 5.6 0 1 1-5.6-5.6M11.3 12l10-10M16.8 6.5V4l3-2.5v2.2l2.7.1-2.9 2.7Z M12.4 12a1.1 1.1 0 1 1-2.2 0 1.1 1.1 0 0 1 2.2 0Z';

// One visual vocabulary for every destination. The flame belongs in the
// Jeremiah wordmark and teaching identity, not as a mismatched nav icon.
export const NAV_ITEMS = [
  { id: ROUTES.HOME, label: 'Home', path: 'M3 10 12 3l9 7v10h-6v-6H9v6H3Z' },
  { id: ROUTES.CLASSROOM, label: 'Classroom', path: LESSON_ICON },
  { id: ROUTES.PROGRESS, label: 'Progress', path: 'M4 20V10m8 10V4m8 16v-7' },
  { id: ROUTES.PROFILE, label: 'Profile', path: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2' },
  { id: ROUTES.BIBLE_SUPPORT, label: 'Bible', path: 'M12 5v16M3 4c3-1 6-1 9 1 3-2 6-2 9-1v16c-3-1-6-1-9 1-3-2-6-2-9-1Z' },
  { id: ROUTES.ASK_JEREMIAH, label: 'Ask', path: 'M21 11.5c0 4.7-4 8.5-9 8.5-1.3 0-2.7-.3-3.8-.8L3 21l1.7-4.7A8.2 8.2 0 0 1 3 11.5C3 6.8 7 3 12 3s9 3.8 9 8.5ZM9.3 9.4c.1-1.4 1.3-2.3 2.7-2.3 1.5 0 2.7 1 2.7 2.4 0 1.8-2.7 2-2.7 3.9M12 16.6h.01' },
];
// Practice is a tab only in builds where the Practice route exists (preview
// builds, practiceRoute.js); production and the pilot never show it.
export const PRACTICE_NAV_ID = 'practice';
const PRACTICE_ITEM = { id: PRACTICE_NAV_ID, label: 'Practice', path: PRACTICE_ICON };
export function navItems(withPractice = practiceEnabled()) {
  if (!withPractice) return NAV_ITEMS;
  const [home, classroom, , , bible, ask] = NAV_ITEMS;
  return [home, { ...classroom, label: 'Lessons' }, PRACTICE_ITEM, { ...ask, label: 'Ask Jeremiah' }, bible];
}
