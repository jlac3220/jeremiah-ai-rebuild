import { randomBytes } from 'node:crypto';
import { CURRICULUM_STUDIES } from '../src/core/classroom/content/curriculumContent.js';
import { createApprovedCorpus } from '../prototypes/jeremiah-live/safety/approvedCorpus.mjs';
import { LIVE_CORPUS_MANIFEST } from '../prototypes/jeremiah-live/safety/liveCorpusManifest.mjs';
import { mp4AudioBound } from '../prototypes/jeremiah-live/voice/audioBound.mjs';
import { approvalLive, voicePreviewPaidApproval } from '../prototypes/jeremiah-live/voice/paidApproval.mjs';
import { openSession } from '../prototypes/jeremiah-live/voice/sessionToken.mjs';
import { VOICE_PREVIEW_OPT_IN, voicePreviewGate } from '../prototypes/jeremiah-live/voice/voicePreviewGate.mjs';
import { createVoiceRouteHandler } from '../prototypes/jeremiah-live/voice/voiceRouteHandler.mjs';
import { openAIRequest } from '../server/openaiService.mjs';
import { redisPasskeyStore } from '../server/ownerPasskey.mjs';
import { redisEval, reserveProviderCall, withPilotService } from '../server/pilotSecurity.mjs';
import { followup, question } from './verify-live-spoken-fixtures.mjs';

const runId = 'dec07-owner-approved-1';
const principal = 'synthetic-verification';
const report = data => console.info(JSON.stringify({ event: 'jeremiah_spoken_check', ...data }));

async function run() {
  const env = {
    ...process.env,
    VERCEL_GIT_COMMIT_REF: 'codex/jeremiah-iphone-trial',
    JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH: 'codex/jeremiah-iphone-trial',
    JEREMIAH_LIVE_VOICE_PREVIEW: VOICE_PREVIEW_OPT_IN,
    JEREMIAH_LIVE_PREVIEW_LOCALE: 'US',
    JEREMIAH_LIVE_VOICE_BUDGET_CENTS: '100',
    JEREMIAH_LIVE_VOICE_MAX_ATTEMPTS: '200',
    PILOT_SESSION_SECRET: randomBytes(32).toString('hex'),
  };
  const approval = voicePreviewPaidApproval(env);
  if (!approvalLive(approval) || !env.OPENAI_API_KEY || !voicePreviewGate(env).enabled) {
    report({ step: 'preflight', result: 'configuration-blocked' });
    return;
  }
  env.PILOT_MODEL_PRICING_JSON = JSON.stringify(approval.pricing);
  env.JEREMIAH_OPENAI_MODEL_FAST = approval.models.teacher;
  env.JEREMIAH_LIVE_VOICE_TTS_VOICE = approval.voice;
  const recordings = [question, followup].map(recording => Buffer.from(recording, 'base64'));
  if (!recordings.every(recording => mp4AudioBound(recording))) {
    report({ step: 'preflight', result: 'fixture-invalid' });
    return;
  }

  // Claim once across retries and rebuilds. Every provider call still uses the
  // existing voice ledger and the shared pilot provider reservation.
  const store = redisPasskeyStore(redisEval);
  if (!await store.setNX('{jeremiah-pilot-v1}:spoken-check:' + runId, 'claimed')) {
    report({ step: 'preflight', result: 'already-claimed' });
    return;
  }
  report({ step: 'preflight', result: 'claimed' });

  const requests = new WeakSet();
  const corpus = createApprovedCorpus({ studies: CURRICULUM_STUDIES, manifest: LIVE_CORPUS_MANIFEST });
  const handler = createVoiceRouteHandler({
    env, gate: voicePreviewGate, isOwner: req => requests.has(req), principalOf: () => principal,
    corpus, request: openAIRequest, evalFn: redisEval, pilotReserve: reserveProviderCall, paidApproval: approval,
  });

  async function call(action, body, headers) {
    const req = {
      method: 'POST', url: '/api/jeremiah/live-voice?action=' + action, body,
      headers: { host: process.env.VERCEL_URL, accept: 'application/x-ndjson', ...headers },
    };
    const parts = [];
    const res = {
      statusCode: 200,
      setHeader() {},
      write(part) { parts.push(String(part)); return true; },
      end(part) { if (part) parts.push(String(part)); },
    };
    requests.add(req);
    const start = Date.now();
    await withPilotService(req, res, 'live-voice', () => handler(req, res), {
      verifiedOwner: { secret: env.PILOT_SESSION_SECRET }, exposeReason: true,
    });
    const lines = parts.join('').trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
    const response = lines.find(line => line.type === 'done') || lines.at(-1) || {};
    const audio = Buffer.concat(lines.filter(line => line.type === 'audio').map(line => Buffer.from(line.b64, 'base64')));
    return {
      response,
      details: {
        status: res.statusCode,
        decision: response.decision ?? null,
        reason: response.reason ?? response.timing?.dropped ?? response.timing?.ttsError ?? null,
        audioBytes: audio.length,
        elapsedMs: Date.now() - start,
        newBirthSource: Boolean(response.sources?.some(id => id.startsWith('NB.'))),
      },
    };
  }

  const opening = await call('open', { surface: { kind: 'ask' } }, { 'content-type': 'application/json' });
  report({ step: 'opening', ...opening.details });
  if (!opening.response.sessionToken) return;
  async function turn(index, previous) {
    return call('turn', recordings[index - 1], {
      'content-type': 'audio/mp4', 'x-live-session': previous.sessionToken, 'x-live-turn': String(index),
    });
  }
  const first = await turn(1, opening.response);
  const firstHeard = /\bborn again\b/i.test(first.response.heard ?? '');
  report({ step: 'question', ...first.details, recognized: firstHeard });
  if (!firstHeard || first.details.decision !== 'teach' || !first.details.audioBytes || !first.details.newBirthSource) {
    report({ step: 'follow-up', result: 'not-tested-first-turn-did-not-pass' });
    return;
  }
  const s = openSession({ secret: env.PILOT_SESSION_SECRET, token: first.response.sessionToken, principal });
  const carriedContext = Boolean(s?.state?.lastTeach && s.state.history?.some(turn => turn.role === 'assistant'));
  const second = await turn(2, first.response);
  report({
    step: 'follow-up', ...second.details, carriedContext,
    recognized: /\bwhy\b.*\bmatter\b/i.test(second.response.heard ?? ''),
  });
}

if (process.env.VERCEL === '1' && process.env.VERCEL_ENV === 'preview'
  && process.env.VERCEL_GIT_COMMIT_REF === 'codex/jeremiah-spoken-check'
  && process.env.JEREMIAH_SPOKEN_CHECK === runId && process.env.PILOT_RELEASE_APPROVED !== 'true') {
  try {
    await run();
  } catch (error) {
    report({ step: 'runner', result: /^redis_[a-z0-9_]{1,30}$/.test(error?.code ?? '') ? error.code : 'unexpected-error' });
  }
}
