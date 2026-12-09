import { prisma } from "@/lib/prisma";
import {
  computeCombinedLeaderboardScore,
  normalizeAiCriteriaRows,
  type AiCriterionScoreRow,
} from "@/lib/ai-rubrics";

export type LeaderboardEntry = {
  rank: number;
  groupId: string;
  groupCode: string;
  projectTitle: string;
  domainName: string | null;
  guideName: string | null;
  avgCgpa: number;
  memberCount: number;
  members: Array<{ usn: string; fullName: string }>;
  hasReport: boolean;
  reportFilename: string | null;
  reportUpdatedAt: string | null;
  aiScoreOutOf50: number;
  hasAiScore: boolean;
  aiAnalyzedAt: string | null;
  aiModelUsed: string | null;
  aiSummary: string | null;
  aiStrengths: string[];
  aiImprovements: string[];
  aiCriteriaRows: AiCriterionScoreRow[];
  guideAvgOutOf10: number | null;
  guideScoreOutOf50: number;
  hasGuideScore: boolean;
  phaseScores: {
    R0: number | null;
    P1: number | null;
    P2: number | null;
  };
  evaluationCount: number;
  combinedScoreOutOf100: number;
  scoringStatus: "COMPLETE" | "PARTIAL" | "PENDING";
};

export type LeaderboardPayload = {
  cycleId: string;
  cycleName: string;
  top10: LeaderboardEntry[];
  allEntries: LeaderboardEntry[];
  summary: {
    totalGroups: number;
    reportsUploaded: number;
    aiAnalyzedCount: number;
    guideEvaluatedCount: number;
    completeScoredCount: number;
    topCombinedScore: number;
    averageCombinedScore: number;
  };
};

export async function getCycleLeaderboard(
  cycleId: string,
  cycleName = "",
): Promise<LeaderboardPayload> {
  const groups = await prisma.group.findMany({
    where: { cycleId },
    orderBy: { code: "asc" },
    include: {
      domain: { select: { name: true } },
      title: { select: { title: true } },
      allocation: {
        select: {
          status: true,
          faculty: { select: { fullName: true } },
        },
      },
      members: {
        orderBy: { role: "asc" },
        select: {
          student: { select: { usn: true, fullName: true } },
        },
      },
      projectReport: {
        select: { filename: true, updatedAt: true },
      },
      aiEvaluation: true,
      evaluations: {
        include: {
          session: { select: { phase: true } },
        },
      },
    },
  });

  const unsorted: LeaderboardEntry[] = groups.map((group) => {
    const phaseScores: { R0: number | null; P1: number | null; P2: number | null } = {
      R0: null,
      P1: null,
      P2: null,
    };
    const guideScores: number[] = [];

    for (const ev of group.evaluations) {
      const numeric = Number(ev.score);
      if (Number.isFinite(numeric)) {
        guideScores.push(numeric);
        phaseScores[ev.session.phase] = numeric;
      }
    }

    const aiEval = group.aiEvaluation;
    const rawAiScore = aiEval ? Number(aiEval.scoreOutOf50) : null;
    const combined = computeCombinedLeaderboardScore({
      aiScoreOutOf50: rawAiScore,
      guideEvaluationScores: guideScores,
    });

    const aiCriteriaRows = aiEval
      ? normalizeAiCriteriaRows(
          Array.isArray(aiEval.criteriaRows)
            ? (aiEval.criteriaRows as Array<{ id?: string; score?: number; reasoning?: string }>)
            : [],
        ).rows
      : [];

    const aiStrengths = Array.isArray(aiEval?.strengths)
      ? aiEval.strengths.filter((s): s is string => typeof s === "string")
      : [];
    const aiImprovements = Array.isArray(aiEval?.improvements)
      ? aiEval.improvements.filter((s): s is string => typeof s === "string")
      : [];

    return {
      rank: 0,
      groupId: group.id,
      groupCode: group.code,
      projectTitle: group.title?.title ?? "Untitled Project",
      domainName: group.domain?.name ?? null,
      guideName:
        group.allocation?.status === "ALLOCATED"
          ? (group.allocation.faculty?.fullName ?? null)
          : null,
      avgCgpa: Number(group.avgCgpa),
      memberCount: group.members.length,
      members: group.members.map((m) => m.student),
      hasReport: Boolean(group.projectReport),
      reportFilename: group.projectReport?.filename ?? null,
      reportUpdatedAt: group.projectReport?.updatedAt.toISOString() ?? null,
      aiScoreOutOf50: combined.aiScoreOutOf50,
      hasAiScore: combined.hasAiScore,
      aiAnalyzedAt: aiEval?.analyzedAt.toISOString() ?? null,
      aiModelUsed: aiEval?.modelUsed ?? null,
      aiSummary: aiEval?.overallSummary ?? null,
      aiStrengths,
      aiImprovements,
      aiCriteriaRows,
      guideAvgOutOf10: combined.guideAvgOutOf10,
      guideScoreOutOf50: combined.guideScoreOutOf50,
      hasGuideScore: combined.hasGuideScore,
      phaseScores,
      evaluationCount: guideScores.length,
      combinedScoreOutOf100: combined.combinedScoreOutOf100,
      scoringStatus: combined.status,
    };
  });

  // Rank order:
  // 1. Groups with at least one score ahead of completely unscored groups
  // 2. Highest combined score (50% AI + 50% Guide)
  // 3. Highest Guide score (/50), then AI score (/50), then avg CGPA, then group code
  const statusWeight = (status: LeaderboardEntry["scoringStatus"]) =>
    status === "COMPLETE" ? 2 : status === "PARTIAL" ? 1 : 0;

  const sorted = [...unsorted].sort((a, b) => {
    if (b.combinedScoreOutOf100 !== a.combinedScoreOutOf100) {
      return b.combinedScoreOutOf100 - a.combinedScoreOutOf100;
    }
    const weightDiff = statusWeight(b.scoringStatus) - statusWeight(a.scoringStatus);
    if (weightDiff !== 0) return weightDiff;
    if (b.guideScoreOutOf50 !== a.guideScoreOutOf50) {
      return b.guideScoreOutOf50 - a.guideScoreOutOf50;
    }
    if (b.aiScoreOutOf50 !== a.aiScoreOutOf50) {
      return b.aiScoreOutOf50 - a.aiScoreOutOf50;
    }
    if (b.avgCgpa !== a.avgCgpa) {
      return b.avgCgpa - a.avgCgpa;
    }
    return a.groupCode.localeCompare(b.groupCode);
  });

  const ranked = sorted.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));

  // Top 10 projects of the branch (preferring projects that have a title or score)
  const top10 = ranked
    .filter((entry) => entry.scoringStatus !== "PENDING" || entry.projectTitle !== "Untitled Project")
    .slice(0, 10)
    .map((entry, idx) => ({ ...entry, rank: idx + 1 }));

  const scored = ranked.filter((e) => e.scoringStatus !== "PENDING");
  const avgCombined =
    scored.length > 0
      ? Math.round(
          (scored.reduce((sum, e) => sum + e.combinedScoreOutOf100, 0) /
            scored.length) *
            100,
        ) / 100
      : 0;

  return {
    cycleId,
    cycleName,
    top10,
    allEntries: ranked,
    summary: {
      totalGroups: ranked.length,
      reportsUploaded: ranked.filter((e) => e.hasReport).length,
      aiAnalyzedCount: ranked.filter((e) => e.hasAiScore).length,
      guideEvaluatedCount: ranked.filter((e) => e.hasGuideScore).length,
      completeScoredCount: ranked.filter((e) => e.scoringStatus === "COMPLETE").length,
      topCombinedScore: top10[0]?.combinedScoreOutOf100 ?? 0,
      averageCombinedScore: avgCombined,
    },
  };
}
