import { describe, expect, it } from "vitest";
import {
  AI_CRITERIA_MAX_TOTAL,
  AI_EVALUATION_CRITERIA,
  computeCombinedLeaderboardScore,
  normalizeAiCriteriaRows,
} from "./ai-rubrics";

describe("AI evaluation rubrics (10 rows / 50%)", () => {
  it("defines exactly 10 criteria totaling 50 marks", () => {
    expect(AI_EVALUATION_CRITERIA).toHaveLength(10);
    expect(AI_CRITERIA_MAX_TOTAL).toBe(50);
  });

  it("clamps out-of-range scores and fills missing rows cleanly", () => {
    const { rows, scoreOutOf50 } = normalizeAiCriteriaRows([
      { id: "technical_difficulty", score: 7.5, reasoning: "Very complex" },
      { id: "real_world_usefulness", score: -2, reasoning: "Negative clamp" },
      { id: "availability_feasibility", score: 4.25, reasoning: "Practical" },
    ]);

    expect(rows).toHaveLength(10);
    expect(rows[0].score).toBe(5);
    expect(rows[1].score).toBe(0);
    expect(rows[2].score).toBe(4.25);
    expect(rows[9].score).toBe(0);
    expect(scoreOutOf50).toBe(9.25);
  });

  it("matches rows even if returned out of order", () => {
    const reversed = [...AI_EVALUATION_CRITERIA].reverse().map((c) => ({
      id: c.id,
      score: 4,
      reasoning: `Good ${c.id}`,
    }));
    const { rows, scoreOutOf50 } = normalizeAiCriteriaRows(reversed);

    expect(rows[0].id).toBe("technical_difficulty");
    expect(rows[9].id).toBe("report_completeness");
    expect(scoreOutOf50).toBe(40);
  });
});

describe("Combined 50% AI + 50% Guide scoring", () => {
  it("combines AI /50 and average guide marks (/10 scaled to /50)", () => {
    const result = computeCombinedLeaderboardScore({
      aiScoreOutOf50: 42.5,
      guideEvaluationScores: [8, 9, 8.5], // avg = 8.5/10 -> 42.5/50
    });

    expect(result.hasAiScore).toBe(true);
    expect(result.hasGuideScore).toBe(true);
    expect(result.guideAvgOutOf10).toBe(8.5);
    expect(result.guideScoreOutOf50).toBe(42.5);
    expect(result.combinedScoreOutOf100).toBe(85);
    expect(result.status).toBe("COMPLETE");
  });

  it("handles missing AI score or missing guide marks gracefully", () => {
    const onlyGuide = computeCombinedLeaderboardScore({
      aiScoreOutOf50: null,
      guideEvaluationScores: [7.5],
    });
    expect(onlyGuide.status).toBe("PARTIAL");
    expect(onlyGuide.aiScoreOutOf50).toBe(0);
    expect(onlyGuide.guideScoreOutOf50).toBe(37.5);
    expect(onlyGuide.combinedScoreOutOf100).toBe(37.5);

    const neither = computeCombinedLeaderboardScore({
      aiScoreOutOf50: null,
      guideEvaluationScores: [],
    });
    expect(neither.status).toBe("PENDING");
    expect(neither.combinedScoreOutOf100).toBe(0);
  });
});
