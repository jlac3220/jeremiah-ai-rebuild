import assert from 'node:assert/strict';
import { startAskVoiceCapture } from '../../src/features/live/askVoiceCapture.js';

let now = 0;
let level;
let tick;
let starts = 0;
const stopped = [];
const submitted = [];
Object.defineProperty(globalThis, 'performance', { value: { now: () => now } });
globalThis.setInterval = callback => { tick = callback; return 1; };
globalThis.clearInterval = () => {};
globalThis.window = {
  AudioContext: class {
    createAnalyser() { return { getFloatTimeDomainData: samples => samples.fill(level) }; }
    createMediaStreamSource() { return { connect() {} }; }
    async resume() {}
    async close() {}
  },
};
globalThis.MediaRecorder = class {
  start() { this.state = 'recording'; }
  stop() {
    this.state = 'inactive';
    this.ondataavailable({ data: new Blob(['sample']) });
    stopped.push(this.onstop);
  }
};

const capture = startAskVoiceCapture({
  stream: {},
  isPlaying: () => false,
  suspended: () => false,
  onStart: () => starts++,
  onTurn: (_, timing) => submitted.push(timing),
  onRetry: assert.fail,
  onFault: assert.fail,
});

function feed(until, rms) {
  level = rms;
  for (; now < until; now += 20) tick();
}

feed(4000, 0.08);
feed(7500, 0.002);
assert.equal(stopped.length, 1);
feed(8000, 0.08);
assert.equal(starts, 2);
stopped[0]();
assert.equal(submitted.length, 1);
assert.equal(submitted[0].superseded, true);
feed(11_600, 0.002);
assert.equal(stopped.length, 2);
capture.cancel();
stopped[1]();
assert.equal(submitted.length, 1);
capture.stop();
