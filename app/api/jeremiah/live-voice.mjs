// Vercel Node Function: owner-only Jeremiah Live voice preview
// (assignment #81 7383683310). 404 unless the owner opts this preview
// deployment in (voicePreviewGate.mjs); production and the pilot host never
// serve it. See app/prototypes/jeremiah-live/VOICE_PREVIEW.md.
// `?action=passkey-*` is the password-free owner passkey (#81 7391842487,
// server/ownerPasskey.mjs). It shares this function to stay within the
// project's function count.
import {handleLiveVoice} from '../../server/liveVoiceHandler.mjs';
import {handleOwnerPasskey,redisPasskeyStore} from '../../server/ownerPasskey.mjs';
import {redisEval} from '../../server/pilotSecurity.mjs';
import {handleSermon} from '../../server/sermonHandler.mjs';
import {handleExtract} from '../../server/extractHandler.mjs';
import {handleBibleRead} from '../../server/bibleReadHandler.mjs';
import {handleAnswerWays} from '../../server/answerWays.mjs';
import {handleMembers} from '../../server/members.mjs';
import {handleSharedNotes,handleSharedPage} from '../../server/sharedNotes.mjs';
import {handleLiveTalk} from '../../server/liveTalkHandler.mjs';

export default async function handler(req,res){
 const action=new URL(req.url||'/','http://x').searchParams.get('action')||'';
 // `?action=talk-*`: real-time Live Jeremiah (server/liveTalkHandler.mjs).
 if(action.startsWith('talk-')){await handleLiveTalk(req,res);return;}
 // `?action=members-*`: the people the owner has invited (server/members.mjs).
 if(action.startsWith('members-')){await handleMembers(req,res);return;}
 // `?action=sermon-*`: recorded sermons to text and notes (server/sermonHandler.mjs).
 if(action.startsWith('sermon-')){await handleSermon(req,res);return;}
 // `?action=extract-*`: ideas from a podcast or web page (server/extractHandler.mjs).
 if(action.startsWith('extract-')){await handleExtract(req,res);return;}
 // `?action=shared-notes`: one message's notes, for whoever he sent the link (server/sharedNotes.mjs).
 if(action==='shared-notes'){await handleSharedNotes(req,res);return;}
 if(action==='notes'){await handleSharedPage(req,res);return;}
 // `?action=answer-ways`: one answer three ways, by ear (server/answerWays.mjs).
 if(action==='answer-ways'){await handleAnswerWays(req,res);return;}
 // `?action=bible-read`: Jeremiah reads a chapter (server/bibleReadHandler.mjs).
 if(action==='bible-read'||action==='bible-check'||action==='lines-read'){await handleBibleRead(req,res);return;}
 if(action.startsWith('passkey-')){await handleOwnerPasskey(req,res,{store:redisPasskeyStore(redisEval)});return;}
 await handleLiveVoice(req,res);
}
