// First-visit tips (owner, Dec 15 2026): one small hint the first time a page
// is opened, always available again from the "?" by the page title and from
// "How it works" in Profile. Wording describes the app, not doctrine.
export const PAGE_TIPS = [
  { id: 'home', title: 'Home',
    text: 'Ask Jeremiah a question, explore Lessons, practice a verse from memory, or read the Bible. When you return, look above the four choices to pick up where you left off.' },
  { id: 'lessons', title: 'Lessons',
    text: 'Begin or continue the featured lesson, or choose a course to see all its lessons. Tap the Scripture reference to read the opening verse.' },
  { id: 'practice', title: 'Practice',
    text: 'Start at any step. Arrange the words in order, then try Recall with the verse hidden. Tap a blank for a hint. Guided practice checks your answers and saves your progress. Tap the verse reference to choose another passage.' },
  { id: 'ask', title: 'Ask Jeremiah',
    text: 'Type your own question, explore a topic, or tap the flame to talk when voice is available. Compare verses keeps your draft open as you read two passages. Jeremiah answers from the app’s teaching standards, and says so when a subject is not covered yet. Tap New to start over.' },
  { id: 'bible', title: 'Bible',
    text: 'Start with the chapter on Today or choose your own. Tap Mark as read when you finish. Return to Today to see your week, open the calendar, or log chapters you read elsewhere.' },
  { id: 'profile', title: 'Profile',
    text: 'Your learning at a glance: your current lesson, what you have mastered and what to revisit.' },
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
