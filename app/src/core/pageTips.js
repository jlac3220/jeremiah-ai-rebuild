// First-visit tips (owner, Dec 15 2026): one small hint the first time a page
// is opened, always available again from the "?" by the page title and from
// "How it works" in Profile. Wording describes the app, not doctrine.
export const PAGE_TIPS = [
  { id: 'home', title: 'Home',
    text: 'Ask Jeremiah a question, explore Lessons, practice a verse from memory, or read the Bible. When you return, look above the four choices to pick up where you left off.' },
  { id: 'lessons', title: 'Lessons',
    text: 'Begin or continue the featured lesson, or choose a course to see all its lessons. Tap the Scripture reference to read the opening verse.' },
  { id: 'practice', title: 'Practice',
    text: 'Read the verse, then tap Start. Jeremiah takes you through each step: put the words in order, fill them in from memory, then say it. Your place is saved. Verses you’ve said from memory turn gold in My verses.' },
  { id: 'ask', title: 'Ask Jeremiah',
    text: 'Type your own question, explore a topic, or tap the flame to talk when voice is available. Compare verses keeps your draft open as you read two passages. Jeremiah answers from the app’s teaching standards, and says so when a subject is not covered yet. Tap New to start over.' },
  { id: 'bible', title: 'Bible',
    text: 'Read a chapter and tap Mark as read. It turns gold on Today, and that day gets a check. Tap any chapter number to open it. If you read in another Bible, tap Add chapters.' },
  { id: 'profile', title: 'Profile',
    text: 'Your week at a glance: a day turns gold when you practice a verse or mark a chapter. Tap a number to see more. Your sermon notes, verses and reading plan are kept here.' },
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
