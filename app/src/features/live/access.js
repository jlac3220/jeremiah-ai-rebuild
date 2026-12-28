// Live turned someone away: what to say, and what their next tap does. The owner confirms
// his passkey, someone he invited is signed back in, and anyone else goes to sign in.
import {memberHere,memberIn} from '../../account/member.js';
import {createOwnerPasskeyClient,ownerHere,passkeyProblem,passkeySupported} from './ownerPasskeyClient.js';

const owner=()=>ownerHere()&&!memberHere();
export const accessLabel=()=>owner()?'Confirm it’s you':memberHere()?'Sign back in':'Sign in';
export const accessNote=()=>owner()?passkeySupported()?'Confirm it’s you first.':'This browser can’t use passkeys. Use Safari or a current Chrome.'
 :memberHere()?'It’s been a while. Sign back in to talk with Jeremiah.':'Jeremiah Live is by invitation right now. Sign in to talk with him.';
// True once they're through. False when the page is leaving for the sign-in screen.
// Throws an Error whose message they can read.
export async function confirmAccess(){
 if(owner()){try{await createOwnerPasskeyClient().verify();return true;}catch(e){throw new Error(passkeyProblem(e));}}
 if(memberHere()){
  try{await memberIn();return true;}
  catch(e){if(e.reason!=='sign-in')throw e;}
 }
 window.location.assign('/?account=1');return false;
}
