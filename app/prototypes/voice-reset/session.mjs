// Standalone design experiment. The private Ask preview uses askVoiceCapture.js
// and the signed voice preview client to preserve one authoritative session.
// The new session owns turn-taking. Capture emits a completed transcript only
// after its end-of-turn signal. Teach returns speech approved by the standards
// service. Playback accepts only that service's audio or a conversational cue.
export function openVoiceSession({ capture, teach, playback, onError }) {
  let generation = 0;
  let pending;
  let closed = false;
  let listening = false;

  function interrupt() {
    generation++;
    pending?.abort();
    pending = undefined;
    playback.stop();
  }

  return {
    async start() {
      if (closed || listening) return;
      listening = true;
      try {
        await capture.start({
          speechStarted() {
            if (!closed) interrupt();
          },
          async speechEnded({ text, complete }) {
            if (closed) return;
            const turn = generation;
            if (pending) return;
            if (!complete || !text?.trim()) {
              playback.repair('I missed some of that. Can you pick up where you left off?');
              return;
            }
            const request = new AbortController();
            pending = request;
            try {
              const reply = await teach(text, { signal: request.signal });
              if (!closed && generation === turn && reply?.audio) {
                await playback.play(reply.audio);
              }
            } catch (error) {
              if (!request.signal.aborted && !closed) onError(error);
            } finally {
              if (pending === request) pending = undefined;
            }
          },
        });
      } catch (error) {
        listening = false;
        if (!closed) onError(error);
      }
    },

    close() {
      if (closed) return;
      closed = true;
      interrupt();
      capture.stop();
    },
  };
}
