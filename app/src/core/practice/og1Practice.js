// OG.1 is the first practice source. Items and spoken lines are derived from
// the lesson's canonical KJV passages; the client and the server allowlist
// import exactly this list.
import OG_1_LESSON from '../classroom/content/OG_1_LESSON.js';
import {practiceItemsFromLesson} from './practiceSource.js';
import {allPracticeLines} from './practiceLines.js';

export const OG1_PRACTICE_ITEMS=practiceItemsFromLesson(OG_1_LESSON);
export const OG1_PRACTICE_LINES=allPracticeLines(OG1_PRACTICE_ITEMS);
