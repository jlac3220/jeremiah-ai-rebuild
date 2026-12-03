// Vercel Node Function: owner-only Jeremiah Live voice preview
// (assignment #81 7383683310). 404 unless the owner opts this preview
// deployment in (voicePreviewGate.mjs); production and the pilot host never
// serve it. See app/prototypes/jeremiah-live/VOICE_PREVIEW.md.
import {handleLiveVoice} from '../../server/liveVoiceHandler.mjs';

export default async function handler(req,res){await handleLiveVoice(req,res);}
