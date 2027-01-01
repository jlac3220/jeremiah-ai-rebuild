// Which lessons people can open (owner, Dec 31 2026: only OG.1 for now). Add a
// lesson here, such as 'NB.1', and it opens for everyone. The rest stay listed as
// coming soon, saved progress in them is kept, and the owner's own device can still
// open every one to check it.
import {ownerHere} from '../../features/live/ownerPasskeyClient.js';
export const OPEN_LESSONS=['OG.1'];
// Where an old link to a closed lesson goes instead.
export const FIRST_LESSON_ID='OG.1.LESSON.18';
export const openToUsers=id=>OPEN_LESSONS.some(d=>String(id||'').startsWith(d+'.'));
export const canOpenLesson=id=>openToUsers(id)||ownerHere();
