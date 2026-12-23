// When the browser blocks the microphone, say what to do (owner's PC, Dec 23 2026).
import assert from 'node:assert/strict';
import {MIC_BLOCKED,MIC_CLOSED,MIC_SYSTEM,isMicBlocked,micProblem,micSteps} from '../src/features/live/micHelp.js';
const e=(name,message='')=>({name,message});
assert.equal(micProblem(e('NotAllowedError','Permission denied')),MIC_BLOCKED);
assert.equal(micProblem(e('NotAllowedError','Permission denied by system')),MIC_SYSTEM);
assert.equal(micProblem(e('NotAllowedError','Permission dismissed')),MIC_CLOSED);
assert.equal(micProblem(e('NotFoundError')),'No microphone was found.');
assert.equal(isMicBlocked(MIC_CLOSED),false);assert.equal(isMicBlocked(MIC_BLOCKED),true);
const win='Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140',ph='Mozilla/5.0 (iPhone; CPU iPhone OS 19_0)';
assert.match(micSteps(MIC_BLOCKED,win,0)[0],/left of the web address/);assert.match(micSteps(MIC_SYSTEM,win,0)[0],/Windows Settings/);assert.match(micSteps(MIC_BLOCKED,ph,5)[0],/^Tap/);
console.log('Microphone help: checked.');
