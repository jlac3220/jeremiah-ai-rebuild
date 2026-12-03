// Vercel Node Function: password-free owner passkey for the private voice
// preview (#81 7391842487). 404 everywhere except the opted-in preview
// branch host. See server/ownerPasskey.mjs.
import {handleOwnerPasskey,redisPasskeyStore} from '../../server/ownerPasskey.mjs';
import {redisEval} from '../../server/pilotSecurity.mjs';

export default async function handler(req,res){await handleOwnerPasskey(req,res,{store:redisPasskeyStore(redisEval)});}
