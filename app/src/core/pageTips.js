// First-visit tips (owner, Dec 15 2026): one small hint the first time a page
// is opened, always available again from the "?" by the page title and from
// "How it works" in Profile. Wording describes the app, not doctrine.
export const PAGE_TIPS = [
  { id: 'home', title: 'Home',
    text: 'Ask Jeremiah a question, explore Lessons, practice a verse from memory, or read the Bible. When you return, look above the four choices to pick up where you left off.' },
  { id: 'lessons', title: 'Lessons',
    text: 'Pick a course to see its lessons. There is one lesson for each part of the course, and your place is saved as you go.' },
  { id: 'practice', title: 'Practice',
    text: 'Tap the words in order to build the verse. Read first lets you see the whole verse or try just the initials. After you build it, try reciting with just the first letters. Use guided practice to work toward mastery.' },
  { id: 'ask', title: 'Ask Jeremiah',
    text: 'Type your own question, explore a topic, or tap the flame to talk when voice is available. Tap a question to edit it before sending, or open the reference to read the passage. Jeremiah answers from the app’s teaching standards, and says so when a subject is not covered yet. Tap New to start over.' },
  { id: 'bible', title: 'Bible',
    text: 'Today shows your reading streak and next chapter. Mark a chapter as read here or at the end of the text. In Books, choose Log to record chapters you read elsewhere. Calendar shows your reading days. In the reader, tap a verse to ask about it or practice it.' },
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
