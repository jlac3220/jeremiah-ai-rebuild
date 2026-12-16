import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ASK_CAPTURE_LIMIT_MS, createAskTurnBoundary } from './turnBoundary.mjs';

test('keeps a long question with thinking pauses together', () => {
  const boundary = createAskTurnBoundary();
  const events = [];
  for (let at = 0; at <= 33_000; at += 20) {
    const quiet = (at >= 6000 && at < 7500) || (at >= 15_000 && at < 18_000) || at >= 29_000;
    const event = boundary.frame(quiet ? 0.003 : 0.055, at, false);
    if (event) events.push(event);
  }
  assert.deepEqual(events, [
    { type: 'candidate' },
    { type: 'start' },
    { type: 'finish', durationMs: 32_380, speechEnd: 28_980 },
  ]);
});

test('ignores a short noise burst and confirms sustained speech over playback', () => {
  const boundary = createAskTurnBoundary();
  assert.equal(boundary.frame(0.09, 0, true)?.type, 'candidate');
  assert.equal(boundary.frame(0.002, 120, true)?.type, 'cancel');
  assert.equal(boundary.frame(0.08, 200, true)?.type, 'candidate');
  assert.equal(boundary.frame(0.08, 360, true), undefined);
  assert.equal(boundary.frame(0.08, 520, true)?.type, 'start');
});

test('reports an overlong turn instead of submitting its clipped audio', () => {
  const boundary = createAskTurnBoundary();
  const events = [];
  for (let at = 0; at <= ASK_CAPTURE_LIMIT_MS + 3000; at += 20) {
    const event = boundary.frame(0.08, at, false);
    if (event) events.push(event.type);
  }
  assert.deepEqual(events, ['candidate', 'start', 'overflow']);
  boundary.frame(0.002, ASK_CAPTURE_LIMIT_MS + 4100, false);
  assert.equal(boundary.frame(0.08, ASK_CAPTURE_LIMIT_MS + 4120, false)?.type, 'candidate');
});
