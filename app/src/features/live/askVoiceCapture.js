import { createAskTurnBoundary } from '../../../prototypes/voice-reset/turnBoundary.mjs';

export const ASK_RECORDING_TYPE = 'audio/mp4;codecs=mp4a.40.2';

export function startAskVoiceCapture({ stream, isPlaying, suspended, onStart, onTurn, onRetry, onFault }) {
  const Context = window.AudioContext || window.webkitAudioContext;
  const context = new Context();
  const boundary = createAskTurnBoundary();
  let recording;
  let generation = 0;
  let speechSequence = 0;
  let timer;
  let stopped = false;

  function cancel() {
    generation++;
    boundary.reset();
    finish();
  }

  function finish(turn) {
    if (!recording) return;
    const { recorder, chunks } = recording;
    recording = undefined;
    const current = generation;
    const sequence = speechSequence;
    recorder.onstop = () => {
      if (current !== generation || !turn) return;
      if (chunks.length) onTurn(new Blob(chunks, { type: ASK_RECORDING_TYPE }), { ...turn, superseded: sequence !== speechSequence });
      else onRetry('I missed that recording. Would you try again?');
    };
    if (recorder.state !== 'inactive') recorder.stop();
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    cancel();
    context.close().catch(() => {});
  }

  function fail() {
    if (stopped) return;
    stop();
    onFault();
  }

  try {
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    context.resume().catch(fail);
    timer = setInterval(() => {
      if (suspended()) return;
      try {
        analyser.getFloatTimeDomainData(samples);
        let power = 0;
        for (const sample of samples) power += sample * sample;
        const level = Math.sqrt(power / samples.length);
        const event = boundary.frame(level, performance.now(), isPlaying());
        if (event?.type === 'candidate') {
          const recorder = new MediaRecorder(stream, { mimeType: ASK_RECORDING_TYPE, audioBitsPerSecond: 48_000 });
          const chunks = [];
          recording = { recorder, chunks };
          recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
          recorder.onerror = fail;
          recorder.start();
        } else if (event?.type === 'start') {
          speechSequence++;
          onStart();
        } else if (event?.type === 'finish') {
          finish({ recordingMs: event.durationMs, speechEnd: event.speechEnd });
        } else if (event?.type === 'cancel' || event?.type === 'overflow') {
          finish();
          if (event.type === 'overflow') onRetry('I reached the recording limit before you finished. Could you try that in two parts?');
        }
      } catch {
        fail();
      }
    }, 20);
    return { cancel, stop };
  } catch (error) {
    stop();
    throw error;
  }
}
