// Vercel Node Function: Practice answer transcription prototype (off by default).
// The handler accepts the raw body either as Vercel's pre-read Buffer or as a
// stream, and caps it at 1 MB either way.
import {handlePracticeTranscribe} from '../../server/practiceTranscribeHandler.mjs';

export default async function handler(req,res){await handlePracticeTranscribe(req,res);}
