import {configuredModel,openAIRequest,OpenAIServiceError,logResponseUsage} from './openaiService.mjs';
import { classroomContentRegistry } from "../src/core/classroom/content/classroomContentRegistry.js";

import { evaluateTeachingChoice } from "../src/core/classroom/teacherLedEngine.js";
import { DISCUSSION_GRADING_RULES, isDiscussionQuestion } from "../src/core/classroom/answerGuidance.js";
import { applicableMisconceptions } from "../src/core/classroom/content/og1Misconceptions.js";

const standards = classroomContentRegistry;

const allowedStrategies = [
  "affirm_and_deepen",
  "clarify",
  "scripture_revisit",
  "contrast",
  "guided_question",
  "misconception_correction",
  "encourage_retry",
];

const schema = {
  type: "object",
  additionalProperties: false,
  required: [
    "verdict",
    "strategy",
    "teacherMessage",
    "followUpPrompt",
    "misconceptionIds",
    "evidenceObserved",
  ],
  properties: {
    verdict: {
      type: "string",
      enum: ["strong", "partial", "weak"],
    },
    strategy: {
      type: "string",
      enum: allowedStrategies,
    },
    teacherMessage: { type: "string" },
    followUpPrompt: { type: "string" },
    misconceptionIds: {
      type: "array",
      items: { type: "string" },
    },
    evidenceObserved: {
      type: "array",
      items: { type: "string" },
    },
  },
};

function getMove(content, moveId) {
  return content.instructionalMoves?.find((move) => move.id === moveId) || null;
}

function deterministicVerdict(move, learnerResponse) {
  if (move.type === "free_response" || move.type === "mastery_response") {
    const raw = String(learnerResponse?.text || "").trim();
    // Same-sound recognizer spellings ("won God", "1 Lord") are the same words
    // as "one God"/"one Lord"; they are not evidence of misunderstanding.
    const text = raw.toLowerCase().replace(/\b(?:won|1)\s+(god|lord)\b/g, "one $1");
    const words = raw.split(/\s+/).filter(Boolean);
    const positive = [
      "god is one",
      "one god",
      "one lord",
      "only one god",
      "lord our god is one",
    ].some((phrase) => text.includes(phrase));
    const exclusion = [
      "no other god",
      "no god beside",
      "beside him there is no god",
      "none else",
      "no other",
    ].some((phrase) => text.includes(phrase));
    const scripture = [
      "deuteronomy",
      "deut 6",
      "isaiah",
      "shema",
      "mark 12",
    ].some((phrase) => text.includes(phrase));

    if (move.type === "mastery_response") {
      if (positive && exclusion && scripture && words.length >= 12) return "strong";
      if ((positive && exclusion) || (positive && scripture)) return "partial";
      return words.length ? "weak" : "weak";
    }

    if (positive && exclusion && words.length >= 8) return "strong";
    if (positive || exclusion) return "partial";
    return words.length ? "weak" : "weak";
  }

  const selected = learnerResponse?.choiceIds || [];
  const expected = move.expectedChoiceIds || [];
  if (!expected.length) return "strong";
  if (expected.every((id) => selected.includes(id))) return "strong";
  return selected.length ? "weak" : "weak";
}

// Open answers use the deeper model when one is set, and otherwise the one he teaches with.
const deepModel = () => { try { return configuredModel('deep'); } catch { return configuredModel('fast'); } };

function fallbackDecision(move, learnerResponse, reason = "", content = null) {
  // A missing semantic assessment is NOT partial understanding. OG.1 lets
  // learners continue, but never fabricates a written score during an outage.
  if (content?.coveredStandards?.length && ["free_response", "mastery_response"].includes(move.type)) {
    return {
      verdict: "unscored", strategy: "continue_without_grade", source: "service-unavailable", diagnostic: reason,
      teacherMessage: "Your explanation is saved. Jeremiah could not assess it right now, so this response will not count toward your score. You can continue learning.",
      followUpPrompt: move.prompt, misconceptionIds: [], evidenceObserved: [],
    };
  }
  // Older standard-by-standard routes retain their existing retry flow.
  if (content?.sourceStandard && ["free_response", "mastery_response"].includes(move.type)) {
    return {
      verdict: "partial", strategy: "encourage_retry", source: "fallback", diagnostic: reason,
      teacherMessage: "Your explanation is saved. Meaning-based assessment is unavailable right now, so this answer has not been marked as mastered. Review the lesson’s Scripture and try again when assessment is available.",
      followUpPrompt: move.prompt, misconceptionIds: [], evidenceObserved: [],
    };
  }
  const verdict = deterministicVerdict(move, learnerResponse);

  if (verdict === "strong") {
    return {
      verdict,
      strategy: "affirm_and_deepen",
      teacherMessage:
        "Yes. Stay with that wording—the text itself is doing the doctrinal work. Now carry that truth into the next move.",
      followUpPrompt: "Continue when you are ready.",
      misconceptionIds: [],
      evidenceObserved: move.evidenceIds || [],
      source: "fallback",
      diagnostic: reason,
    };
  }

  return {
    verdict,
    strategy: move.scripture?.length ? "scripture_revisit" : "clarify",
    teacherMessage:
      "Not quite yet. Jeremiah is keeping you inside the required truth instead of moving on too quickly. Look again at the exact claim in front of you and let the wording narrow your answer.",
    followUpPrompt: move.prompt || "Try the move again with the central truth in view.",
    misconceptionIds: [],
    evidenceObserved: [],
    source: "fallback",
    diagnostic: reason,
  };
}

function extractOutputText(responseJson) {
  for (const item of responseJson?.output || []) {
    if (item?.type !== "message") continue;
    for (const part of item?.content || []) {
      if (part?.type === "output_text" && part?.text) return part.text;
    }
  }
  return "";
}

// Keeps only IDs the current move can legitimately produce: misconception IDs
// from the catalog entries applicable to this move, and evidence IDs listed on
// this move. Anything else (unknown, other-move, other-standard) is dropped.
export function sanitizeDecision(decision, content, move) {
  const knownMisconceptions = new Set(
    applicableMisconceptions(content.brain?.misconceptions, move).map((item) => item.id)
  );
  const moveEvidence = new Set(move?.evidenceIds || []);
  const unique = (items) => [...new Set((Array.isArray(items) ? items : []).map(String))];

  return {
    verdict: ["strong", "partial", "weak"].includes(decision.verdict)
      ? decision.verdict
      : "weak",
    strategy: allowedStrategies.includes(decision.strategy)
      ? decision.strategy
      : "clarify",
    teacherMessage: String(decision.teacherMessage || "").slice(0, 900),
    followUpPrompt: String(decision.followUpPrompt || "").slice(0, 500),
    misconceptionIds: unique(decision.misconceptionIds).filter((id) =>
      knownMisconceptions.has(id)
    ),
    evidenceObserved: unique(decision.evidenceObserved).filter((id) => moveEvidence.has(id)),
    source: "openai",
  };
}

export async function teachWithJeremiah({
  standardId,
  moveId,
  learnerResponse,
  learnerState = {},
}, {fetcher=fetch}={}) {
  const content = standards[standardId];
  if (!content) throw new Error("Unknown Jeremiah standard.");

  const move = getMove(content, moveId);
  if (!move) throw new Error("Unknown instructional move.");

  if (move.type === "launch" || move.type === "complete") {
    return {
      verdict: "strong",
      strategy: "affirm_and_deepen",
      teacherMessage: move.teacherLine || move.body || "Continue.",
      followUpPrompt: move.ctaLabel || "Continue",
      misconceptionIds: [],
      evidenceObserved: [],
      source: "engine",
    };
  }

  const authoredDecision = evaluateTeachingChoice(move, learnerResponse);
  if (authoredDecision) return authoredDecision;

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return fallbackDecision(move, learnerResponse, "OPENAI_API_KEY missing", content);

  try {
  const isDeepMove = ["free_response", "mastery_response"].includes(move.type);
  const model = isDeepMove
    ? deepModel()
    : configuredModel('fast');

  const developerPrompt = [
    "You are Jeremiah, the adaptive teacher inside Jeremiah.app.",
    "The hard-coded standard is the authority. You may adapt HOW the content is taught, never WHAT must be learned.",
    "Evaluate only the learner response to the current instructional move.",
    "Do not invent doctrine, Scripture, required content, or a new curriculum path.",
    "Use a warm, direct, intelligent teaching voice for adults and young adults. Do not sound like a chatbot or a sermon cliché.",
    "When the answer is wrong or partial, teach one useful thing and point the learner back into the move. Do not simply say incorrect.",
    "When the answer is strong, affirm specifically and deepen the connection in one or two sentences.",
    "If encounter memory is supplied, use it only when it genuinely helps: for example, reconnect a word the learner marked or a source they explored. Do not force a reference to it.",
    "Keep teacherMessage concise (normally under 110 words) and followUpPrompt under 45 words.",
    "Only return misconception IDs listed in standard.misconceptions; they are the ones that apply to this move. If that list is empty, return no misconception IDs.",
    "Return a misconception ID only when the learner's own words assert that claim. A missing idea, an incomplete answer or a vague answer is a gap, not a misconception: teach toward the gap and return no ID for it.",
    "Return only evidence IDs listed in currentMove.evidenceIds.",
    "Judge meaning, not spelling. Answers may be dictated: spelling, capitalization, punctuation and same-sound words (here/hear, won/one, Isreal/Israel) are never evidence of misunderstanding. Do not treat a misheard spelling as a wrong or missing idea, and do not credit an idea the learner did not express.",
    "When assessmentCriteria are supplied, assess every criterion by meaning, not by keyword presence. A verse citation alone does not show understanding. Give a strong verdict only when all criteria are demonstrated. Return the current evidence IDs only when their criteria are met. Otherwise identify the specific gap and teach toward it without writing the learner’s complete answer for them.",
    ...(isDiscussionQuestion(move) ? DISCUSSION_GRADING_RULES : []),
  ].join("\n");

  const modelInput = {
    standard: {
      id: content.standardId,
      title: content.standardTitle,
      essentialQuestion: content.brain?.essentialQuestion,
      masteryTarget: content.brain?.masteryTarget,
      scopeAndClarifications: content.coveredStandards?.filter(s=>move.standardIds?.includes(s.id)).map(s=>s.scope).join("\n") || content.sourceStandard?.scope || "",
      readinessEvidence: content.coveredStandards?.filter(s=>move.standardIds?.includes(s.id)).flatMap(s=>s.evidence) || content.sourceStandard?.evidence || [],
      requiredKnowledge: content.brain?.requiredKnowledge,
      misconceptions: applicableMisconceptions(content.brain?.misconceptions, move).map(({id,label,description})=>({id,label,description})),
      evidenceOfUnderstanding: content.brain?.evidenceOfUnderstanding,
      teacherGuardrails: content.brain?.teacherGuardrails,
    },
    currentMove: {
      id: move.id,
      type: move.type,
      title: move.title,
      body: move.body || "",
      prompt: move.prompt || "",
      scripture: move.scripture || [],
      choices: move.choices || [],
      expectedChoiceIds: move.expectedChoiceIds || [],
      evidenceIds: move.evidenceIds || [],
      assessmentCriteria: move.assessmentCriteria || [],
    },
    learner: {
      response: learnerResponse,
      completedMoveIds: learnerState.completedMoveIds || [],
      evidenceIds: learnerState.evidenceIds || [],
      priorMisconceptions: learnerState.misconceptions || [],
      attemptsOnCurrentMove:
        learnerState.attemptsByMove?.[move.id] || 0,
      encounterMemory: learnerState.encounterData || null,
    },
  };

  const apiResponse = await openAIRequest("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      store: false,
      // Room for the model to think as well as answer; 900 was cut off before the answer.
      max_output_tokens: 2500,
      instructions: developerPrompt,
      input: [
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: JSON.stringify(modelInput),
            },
          ],
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "jeremiah_teacher_decision",
          strict: true,
          schema,
        },
      },
    }),
  },{service:'teach',fetcher});

  const responseJson = await apiResponse.json();
  logResponseUsage('teach',responseJson);
  const outputText = extractOutputText(responseJson);

  try {
    const decision = sanitizeDecision(JSON.parse(outputText), content, move);
    const hasObjectiveKey = (move.expectedChoiceIds || []).length > 0;
    if (hasObjectiveKey) {
      decision.verdict = deterministicVerdict(move, learnerResponse);
      if (decision.verdict === "strong" && decision.strategy === "misconception_correction") {
        decision.strategy = "affirm_and_deepen";
        decision.misconceptionIds = [];
      }
    }

    return {
      ...decision,
      model,
      responseId: responseJson.id || "",
    };
  } catch {
    return fallbackDecision(move, learnerResponse, "Structured output parse failed", content);
  }
  } catch(error) { return fallbackDecision(move,learnerResponse,error instanceof OpenAIServiceError||error?.code==='pricing_not_configured'?error.code:'assessment_unavailable',content); }
}
