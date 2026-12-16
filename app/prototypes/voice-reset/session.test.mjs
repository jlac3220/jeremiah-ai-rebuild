import assert from 'node:assert/strict';
import { openVoiceSession } from './session.mjs';
let events, finish;
const taught = [], played = [], repairs = [];
const session = openVoiceSession({
  capture: { start(callbacks) { events = callbacks; }, stop() {} },
  teach(text) { taught.push(text); return new Promise(resolve => { finish = resolve; }); },
  playback: { play(audio) { played.push(audio); }, stop() {}, repair(text) { repairs.push(text); } },
  onError(error) { throw error; },
});
await session.start();
events.speechStarted();
const text = "Let's talk about the Shema. Some people say one God reveals himself as Father, Son, and the Holy Ghost, and others say three persons in the same Godhead.";
const turn = events.speechEnded({ text, complete: true });
assert.deepEqual(taught, [text]);
events.speechStarted();
finish({ audio: 'stale' });
await turn;
assert.deepEqual(played, []);
await events.speechEnded({ text: 'Shema', complete: false });
assert.equal(repairs.length, 1);
assert.deepEqual(taught, [text]);
const next = events.speechEnded({ text, complete: true });
finish({ audio: 'approved' });
await next;
assert.deepEqual(played, ['approved']);
session.close();
await events.speechEnded({ text, complete: true });
assert.equal(taught.length, 2);
