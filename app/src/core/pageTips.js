// First-visit tips (owner, Dec 15 2026): one small hint the first time a page
// is opened, always available again from the "?" by the page title and from
// "How it works" in Profile. Wording describes the app, not doctrine.
export const PAGE_TIPS = [
  { id: 'home', title: 'Home',
    text: 'Pick up where you left off, or choose something below to begin. The bar under the verse always takes you back to what you were doing last.' },
  { id: 'lessons', title: 'Lessons',
    text: 'Pick a course to see its lessons. There is one lesson for each part of the course, and your place is saved as you go.' },
  { id: 'practice', title: 'Practice',
    text: 'Hide the Word in your heart. Choose verses by lesson or topic, or search any word in the Bible, then practice until you can say them from memory.' },
  { id: 'ask', title: 'Ask Jeremiah',
    text: 'Ask a question about the faith. Jeremiah answers from the app’s teaching standards, and says so when a subject is not covered yet. Tap New to start over.' },
  { id: 'bible', title: 'Bible',
    text: 'Read the King James Bible. Tap “Mark as read” at the end of a chapter to count it in your reading tracker, where you can also pick a reading plan. Tap the chapter title to go to another book or chapter, and Aa to change the text size.' },
  { id: 'profile', title: 'Profile',
    text: 'Your learning at a glance: your current lesson, what you have mastered and what to revisit. It all stays in this browser.' },
];

const KEY = 'jeremiah.tips.seen.v1';

function readSeen() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; }
}

export function tipFor(id) { return PAGE_TIPS.find((t) => t.id === id) || null; }

export function tipSeen(id) { return !!readSeen()[id]; }

export function markTipSeen(id) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...readSeen(), [id]: true })); } catch { /* storage off */ }
}

export function resetTips() {
  try { localStorage.removeItem(KEY); } catch { /* storage off */ }
}
