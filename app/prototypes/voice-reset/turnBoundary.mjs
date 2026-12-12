// Timing is measured from the first speech candidate, including pauses.
export const ASK_CAPTURE_LIMIT_MS = 40_000;
export const ASK_VERIFIED_LIMIT_MS = 42_000;

export function createAskTurnBoundary() {
  let floor = 0.004;
  let first = null;
  let lastVoice = null;
  let confirmed = false;
  let waitForQuiet = false;

  function reset() {
    first = lastVoice = null;
    confirmed = waitForQuiet = false;
  }

  return {
    reset,
    frame(level, at, playing) {
      const threshold = playing && !confirmed
        ? Math.max(0.04, floor * 5)
        : Math.max(0.012, floor * 3);
      const voiced = level > threshold;
      if (waitForQuiet) {
        if (voiced) lastVoice = at;
        else if (at - lastVoice >= 1000) reset();
        return;
      }
      if (first === null) {
        if (!voiced) {
          floor += (level - floor) * 0.035;
          return;
        }
        first = lastVoice = at;
        return { type: 'candidate' };
      }

      if (voiced) lastVoice = at;
      if (!confirmed) {
        if (at - lastVoice > 100) {
          reset();
          return { type: 'cancel' };
        }
        if (voiced && at - first >= (playing ? 320 : 160)) {
          confirmed = true;
          return { type: 'start' };
        }
        return;
      }

      const durationMs = at - first;
      const silenceMs = lastVoice - first >= 1800 ? 3400 : 1200;
      if (at - lastVoice >= silenceMs) {
        const speechEnd = lastVoice;
        reset();
        return { type: 'finish', durationMs, speechEnd };
      }
      if (durationMs >= ASK_CAPTURE_LIMIT_MS) {
        lastVoice = at;
        waitForQuiet = true;
        return { type: 'overflow' };
      }
    },
  };
}
