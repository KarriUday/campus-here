import { prisma } from "@/lib/prisma";
import {
  AI_EVALUATION_CRITERIA,
  normalizeAiCriteriaRows,
  type AiCriterionScoreRow,
  type RawAiCriterionInput,
} from "@/lib/ai-rubrics";

const MAX_REPORT_CHARS_FOR_PROMPT = 28_000;
const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

export class AiEvaluationError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = "AiEvaluationError";
  }
}

type GeminiPayload = {
  overallSummary?: string;
  strengths?: string[];
  improvements?: string[];
  rows?: RawAiCriterionInput[];
};

function buildPrompt(input: {
  projectTitle: string;
  domainName?: string | null;
  problemStatement?: string | null;
  reportText: string;
}): string {
  const trimmedReport = input.reportText.trim();
  const excerpt =
    trimmedReport.length > MAX_REPORT_CHARS_FOR_PROMPT
      ? `${trimmedReport.slice(0, MAX_REPORT_CHARS_FOR_PROMPT)}\n\n[Truncated after ${MAX_REPORT_CHARS_FOR_PROMPT} characters]`
      : trimmedReport;

  const criteriaGuide = AI_EVALUATION_CRITERIA.map(
    (c, idx) =>
      `${idx + 1}. id="${c.id}" | "${c.name}" (0 to ${c.maxScore}): ${c.description}`,
  ).join("\n");

  return [
    "You are an impartial senior engineering project evaluator for a university Computer Science & Engineering department.",
    "Evaluate the student project strictly and fairly based on its Project Title, Problem Statement, and Project Report text.",
    "Score ALL 10 criteria rows below from 0.0 to 5.0 (in 0.25 or 0.5 increments where appropriate), where 5.0 is publication/production-grade excellence and 0.0 means completely missing or trivial.",
    "Pay special attention to technical difficulty, real-world usefulness, practical availability/feasibility, novelty, architecture, implementation depth, validation, and report quality.",
    "",
    "10 EVALUATION CRITERIA (use the exact `id` string for each row):",
    criteriaGuide,
    "",
    `PROJECT TITLE: ${input.projectTitle}`,
    input.domainName ? `DOMAIN: ${input.domainName}` : "",
    input.problemStatement
      ? `PROBLEM STATEMENT: ${input.problemStatement}`
      : "",
    "",
    "PROJECT REPORT CONTENT:",
    excerpt,
    "",
    "Return valid JSON only with keys: overallSummary (2-3 sentences), strengths (array of up to 3 concise bullets), improvements (array of up to 3 concise bullets), and rows (exactly 10 objects with id, score, reasoning).",
  ]
    .filter(Boolean)
    .join("\n");
}

function parseGeminiJson(rawText: string): GeminiPayload {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned) as GeminiPayload;
  } catch {
    throw new AiEvaluationError(
      "AI returned an unexpected response format. Please retry.",
      502,
    );
  }
}

export async function analyzeWithGemini(input: {
  projectTitle: string;
  domainName?: string | null;
  problemStatement?: string | null;
  reportText: string;
  apiKeyOverride?: string;
  modelOverride?: string;
}): Promise<{
  rows: AiCriterionScoreRow[];
  scoreOutOf50: number;
  overallSummary: string;
  strengths: string[];
  improvements: string[];
  modelUsed: string;
}> {
  const apiKey = (
    input.apiKeyOverride?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    ""
  );
  if (!apiKey) {
    throw new AiEvaluationError(
      "Google AI Studio API key is missing. Add GEMINI_API_KEY to .env or enter a key in the analyzer.",
      400,
    );
  }

  if (!input.reportText.trim()) {
    throw new AiEvaluationError(
      "Project report text is required before running AI analysis.",
      400,
    );
  }

  const model =
    input.modelOverride?.trim() ||
    process.env.GEMINI_MODEL?.trim() ||
    DEFAULT_GEMINI_MODEL;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: buildPrompt(input) }],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              overallSummary: { type: "STRING" },
              strengths: {
                type: "ARRAY",
                items: { type: "STRING" },
              },
              improvements: {
                type: "ARRAY",
                items: { type: "STRING" },
              },
              rows: {
                type: "ARRAY",
                items: {
                  type: "OBJECT",
                  properties: {
                    id: { type: "STRING" },
                    score: { type: "NUMBER" },
                    reasoning: { type: "STRING" },
                  },
                  required: ["id", "score", "reasoning"],
                },
              },
            },
            required: ["overallSummary", "rows"],
          },
        },
      }),
    });
  } catch (error) {
    throw new AiEvaluationError(
      `Could not reach Google AI Studio: ${error instanceof Error ? error.message : String(error)}`,
      502,
    );
  }

  if (!response.ok) {
    const errBody = await response.json().catch(() => null);
    const errMsg =
      errBody?.error?.message ||
      `Google AI Studio returned HTTP ${response.status}.`;
    throw new AiEvaluationError(errMsg, response.status === 400 ? 400 : 502);
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };

  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new AiEvaluationError(
      "Google AI Studio returned an empty evaluation.",
      502,
    );
  }

  const parsed = parseGeminiJson(text);
  const { rows, scoreOutOf50 } = normalizeAiCriteriaRows(parsed.rows);

  const overallSummary =
    typeof parsed.overallSummary === "string" && parsed.overallSummary.trim()
      ? parsed.overallSummary.trim()
      : "Project evaluated across 10 standardized engineering criteria.";

  const strengths = Array.isArray(parsed.strengths)
    ? parsed.strengths
        .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
        .slice(0, 5)
    : [];

  const improvements = Array.isArray(parsed.improvements)
    ? parsed.improvements
        .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
        .slice(0, 5)
    : [];

  return {
    rows,
    scoreOutOf50,
    overallSummary,
    strengths,
    improvements,
    modelUsed: model,
  };
}

/**
 * Runs Gemini analysis for a group using its registered title + stored report
 * (or supplied reportText) and persists the 10-row score out of 50.
 */
export async function runAndSaveAiEvaluation(options: {
  groupId: string;
  analyzedById: string;
  reportTextOverride?: string;
  apiKeyOverride?: string;
  modelOverride?: string;
}) {
  const group = await prisma.group.findUnique({
    where: { id: options.groupId },
    include: {
      domain: { select: { name: true } },
      title: { select: { title: true, problemStatement: true } },
      projectReport: { select: { rawText: true, filename: true } },
    },
  });

  if (!group) {
    throw new AiEvaluationError("Group not found.", 404);
  }

  const projectTitle = group.title?.title?.trim();
  if (!projectTitle) {
    throw new AiEvaluationError(
      `Group ${group.code} does not have a registered project title yet.`,
      400,
    );
  }

  const reportText =
    options.reportTextOverride?.trim() || group.projectReport?.rawText?.trim() || "";
  if (!reportText) {
    throw new AiEvaluationError(
      `Group ${group.code} has no uploaded project report yet. Upload a PDF report or paste report text first.`,
      400,
    );
  }

  const analysis = await analyzeWithGemini({
    projectTitle,
    domainName: group.domain?.name ?? null,
    problemStatement: group.title?.problemStatement ?? null,
    reportText,
    apiKeyOverride: options.apiKeyOverride,
    modelOverride: options.modelOverride,
  });

  const saved = await prisma.aiEvaluation.upsert({
    where: { groupId: group.id },
    create: {
      cycleId: group.cycleId,
      groupId: group.id,
      projectTitle,
      criteriaRows: analysis.rows,
      scoreOutOf50: analysis.scoreOutOf50,
      overallSummary: analysis.overallSummary,
      strengths: analysis.strengths,
      improvements: analysis.improvements,
      modelUsed: analysis.modelUsed,
      analyzedById: options.analyzedById,
      analyzedAt: new Date(),
    },
    update: {
      projectTitle,
      criteriaRows: analysis.rows,
      scoreOutOf50: analysis.scoreOutOf50,
      overallSummary: analysis.overallSummary,
      strengths: analysis.strengths,
      improvements: analysis.improvements,
      modelUsed: analysis.modelUsed,
      analyzedById: options.analyzedById,
      analyzedAt: new Date(),
    },
  });

  return {
    id: saved.id,
    groupId: saved.groupId,
    groupCode: group.code,
    projectTitle: saved.projectTitle,
    criteriaRows: analysis.rows,
    scoreOutOf50: Number(saved.scoreOutOf50),
    overallSummary: saved.overallSummary,
    strengths: analysis.strengths,
    improvements: analysis.improvements,
    modelUsed: saved.modelUsed,
    analyzedAt: saved.analyzedAt.toISOString(),
  };
}
