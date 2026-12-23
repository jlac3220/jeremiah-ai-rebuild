import { ROUTES } from '../../app/routes';
import { LESSON_ICON, PRACTICE_ICON, NAV_ITEMS } from './navItems';

const marks = {
  lesson: LESSON_ICON,
  practice: PRACTICE_ICON,
  bible: NAV_ITEMS.find(item => item.id === ROUTES.BIBLE_SUPPORT).path,
  progress: NAV_ITEMS.find(item => item.id === ROUTES.PROGRESS).path,
  notes: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0Z M5 11a7 7 0 0 0 14 0 M12 18v3 M8.5 21h7',
  tracker: 'M4 5h16v16H4Z M8 3v4m8-4v4M4 10h16M9 15l2 2 4-4'
};

export default function SectionMark({ kind }) {
  const color = kind === 'tracker' ? 'bible' : kind === 'progress' ? 'lesson' : kind === 'notes' ? 'ask' : kind;
  return <span className={'section-mark ft-' + color} aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={marks[kind]} />
    </svg>
  </span>;
}
