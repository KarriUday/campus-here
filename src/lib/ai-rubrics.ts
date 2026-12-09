/**
 * 10-row AI evaluation rubric (each 0–5, total = 50 marks = 50% leaderboard weight)
 * combined with Guide / Teacher review marks (scaled to 50 marks = 50% weight).
 */

export type AiCriterionDefinition = {
  id: string;
  name: string;
  maxScore: number;
  description: string;
};

export const AI_EVALUATION_CRITERIA: readonly AiCriterionDefinition[] = [
  {
    id: "technical_difficulty",
    name: "Technical Difficulty & Complexity",
    maxScore: 5,
    description:
      "Engineering challenge, algorithmic complexity, concurrency/scale considerations, and non-trivial problem solving.",
  },
  {
    id: "real_world_usefulness",
    name: "Real-World Usefulness & Impact",
    maxScore: 5,
    description:
      "Practical utility for end users, societal/industry relevance, and measurable value created.",
  },
  {
    id: "availability_feasibility",
    name: "Availability & Deployment Feasibility",
    maxScore: 5,
    description:
      "Availability of datasets, APIs, hardware/cloud resources, operational cost viability, and realistic deployability.",
  },
  {
    id: "novelty_originality",
    name: "Novelty & Originality",
    maxScore: 5,
    description:
      "Differentiation from standard clones or prior work, creative methodology, and innovative extensions.",
  },
  {
    id: "problem_clarity",
    name: "Problem Clarity & Scope",
    maxScore: 5,
    description:
      "Sharp problem definition, well-scoped objectives, clear constraints, and target user identification.",
  },
  {
    id: "architecture_design",
    name: "System Architecture & Design",
    maxScore: 5,
    description:
      "Modularity, database/schema modeling, API contracts, security boundaries, and architectural rigor.",
  },
  {
    id: "implementation_depth",
    name: "Implementation Depth & Tech Stack",
    maxScore: 5,
    description:
      "Appropriateness of the chosen tech stack, depth of implemented modules, and engineering execution quality.",
  },
  {
    id: "validation_benchmarks",
    name: "Testing, Validation & Results",
    maxScore: 5,
    description:
      "Empirical benchmarks, quantitative accuracy/latency/usability metrics, edge-case testing, and comparisons.",
  },
  {
    id: "literature_gap_analysis",
    name: "Literature Survey & Gap Analysis",
    maxScore: 5,
    description:
      "Quality of surveyed papers/systems and clear identification of gaps the proposed project addresses.",
  },
  {
    id: "report_completeness",
    name: "Report Structure & Completeness",
    maxScore: 5,
    description:
      "Clarity of technical writing, logical flow, diagrams/evidence referenced, and overall documentation maturity.",
  },
] as const;

export const AI_CRITERIA_MAX_TOTAL = AI_EVALUATION_CRITERIA.reduce(
  (sum, item) => sum + item.maxScore,
  0,
); // 50

export type AiCriterionScoreRow = {
  id: string;
  name: string;
  score: number;
  maxScore: number;
  reasoning: string;
};

export type RawAiCriterionInput = {
  id?: string;
  name?: string;
  score?: number | string;
  reasoning?: string;
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Normalizes arbitrary AI output into the canonical 10-row rubric, clamping each
 * criterion to [0, maxScore] and guaranteeing a deterministic sum out of 50.
 */
export function normalizeAiCriteriaRows(
  rawRows: RawAiCriterionInput[] | undefined | null,
): { rows: AiCriterionScoreRow[]; scoreOutOf50: number } {
  const input = Array.isArray(rawRows) ? rawRows : [];

  const rows: AiCriterionScoreRow[] = AI_EVALUATION_CRITERIA.map(
    (criterion, index) => {
      const matched =
        input.find(
          (item) =>
            typeof item?.id === "string" &&
            item.id.trim().toLowerCase() === criterion.id,
        ) ??
        input.find(
          (item) =>
            typeof item?.name === "string" &&
            item.name.trim().toLowerCase() === criterion.name.toLowerCase(),
        ) ??
        input[index];

      const numeric =
        typeof matched?.score === "number"
          ? matched.score
          : typeof matched?.score === "string"
            ? Number.parseFloat(matched.score)
            : 0;

      const safeScore = Number.isFinite(numeric)
        ? round2(Math.max(0, Math.min(criterion.maxScore, numeric)))
        : 0;

      const reasoning =
        typeof matched?.reasoning === "string" && matched.reasoning.trim()
          ? matched.reasoning.trim().slice(0, 600)
          : "No detailed justification provided for this criterion.";

      return {
        id: criterion.id,
        name: criterion.name,
        score: safeScore,
        maxScore: criterion.maxScore,
        reasoning,
      };
    },
  );

  const scoreOutOf50 = round2(rows.reduce((sum, row) => sum + row.score, 0));
  return { rows, scoreOutOf50 };
}

export type CombinedScoreBreakdown = {
  aiScoreOutOf50: number;
  hasAiScore: boolean;
  guideAvgOutOf10: number | null;
  guideScoreOutOf50: number;
  hasGuideScore: boolean;
  combinedScoreOutOf100: number;
  status: "COMPLETE" | "PARTIAL" | "PENDING";
};

/**
 * Combines 50% AI score (out of 50) + 50% Guide/Teacher evaluation marks
 * (average of R0/P1/P2 scores out of 10, scaled to 50) into a total out of 100.
 */
export function computeCombinedLeaderboardScore(input: {
  aiScoreOutOf50: number | null | undefined;
  guideEvaluationScores: number[];
}): CombinedScoreBreakdown {
  const hasAiScore =
    typeof input.aiScoreOutOf50 === "number" &&
    Number.isFinite(input.aiScoreOutOf50);

  const aiScoreOutOf50 = hasAiScore
    ? round2(Math.max(0, Math.min(50, input.aiScoreOutOf50 as number)))
    : 0;

  const validGuideScores = input.guideEvaluationScores.filter(
    (s) => typeof s === "number" && Number.isFinite(s),
  );
  const hasGuideScore = validGuideScores.length > 0;

  const guideAvgOutOf10 = hasGuideScore
    ? round2(
        validGuideScores.reduce(
          (sum, val) => sum + Math.max(0, Math.min(10, val)),
          0,
        ) / validGuideScores.length,
      )
    : null;

  const guideScoreOutOf50 =
    guideAvgOutOf10 !== null ? round2((guideAvgOutOf10 / 10) * 50) : 0;

  const combinedScoreOutOf100 = round2(aiScoreOutOf50 + guideScoreOutOf50);

  const status =
    hasAiScore && hasGuideScore
      ? "COMPLETE"
      : hasAiScore || hasGuideScore
        ? "PARTIAL"
        : "PENDING";

  return {
    aiScoreOutOf50,
    hasAiScore,
    guideAvgOutOf10,
    guideScoreOutOf50,
    hasGuideScore,
    combinedScoreOutOf100,
    status,
  };
}
