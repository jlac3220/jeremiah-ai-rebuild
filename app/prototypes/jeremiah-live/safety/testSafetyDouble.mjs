// TEST DOUBLE ONLY (assignment #81 7383105978). Builds a safety layer that
// reports `accepted` so the broker/host MECHANICS tests (budget, sideband,
// termination) can run past the safety lock. The review and acceptance
// records below are fake and say so; nothing outside a test imports this
// file, and the shipped scripts.mjs review is the owner's own record.
import {CURRICULUM_STUDIES} from '../../../src/core/classroom/content/curriculumContent.js';
import {createApprovedCorpus} from './approvedCorpus.mjs';
import {LIVE_CORPUS_MANIFEST} from './liveCorpusManifest.mjs';
import {createLiveSafety} from './liveSafety.mjs';
import {scriptsWordingSha256} from './scripts.mjs';
import {trustedPreviewContext} from './previewContext.mjs';

// A context minted the same way the route mints one: owner verified and the
// server declaring the approved US locale.
export const testContext=()=>trustedPreviewContext({env:{JEREMIAH_LIVE_PREVIEW_LOCALE:'US'},ownerVerified:true});

export const TEST_REVIEW=Object.freeze({reviewed:true,reviewedBy:'TEST-DOUBLE-NOT-A-REVIEW',audiences:['adult'],locale:'US',wordingSha256:scriptsWordingSha256()});
export const TEST_ACCEPTANCE=Object.freeze({independentSafetyAcceptance:true,reviewer:'TEST-DOUBLE-NOT-AN-ACCEPTANCE'});
export const SHEMA_ANSWER='There is one God. Deuteronomy 6:4 says, “Hear, O Israel: The LORD our God is one LORD.”';
// Keep single-topic regressions on their original Shema fixture.
export const liveCorpus=()=>createApprovedCorpus({studies:CURRICULUM_STUDIES,manifest:{
 ...LIVE_CORPUS_MANIFEST,version:'live-corpus-2026-12-03.1',audiences:{adult:['OG.1.1.18'],minor:[]},
}});
export function testSafety({generate,moderate,calls=[],...rest}={}){
 return createLiveSafety({
  corpus:liveCorpus(),review:TEST_REVIEW,acceptance:TEST_ACCEPTANCE,context:testContext(),
  generate:generate||(async req=>{calls.push(req);return {status:'answered',answer:SHEMA_ANSWER,standardIds:[req.standards[0].id],verdict:'strong',score:9,progress:{mastered:true}};}),
  moderate:moderate||(async()=>({flagged:false,categories:[]})),
  ...rest,
 });
}
