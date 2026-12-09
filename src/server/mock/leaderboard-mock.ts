import {
  AI_EVALUATION_CRITERIA,
  computeCombinedLeaderboardScore,
  normalizeAiCriteriaRows,
  type AiCriterionScoreRow,
} from "@/lib/ai-rubrics";
import { analyzeWithGemini } from "@/server/services/ai-evaluation";
import type {
  LeaderboardEntry,
  LeaderboardPayload,
} from "@/server/services/leaderboard";

type MockGroupRecord = {
  groupId: string;
  groupCode: string;
  projectTitle: string;
  domainName: string;
  problemStatement: string;
  guideName: string;
  avgCgpa: number;
  members: Array<{ usn: string; fullName: string }>;
  phaseScores: { R0: number | null; P1: number | null; P2: number | null };
  report: {
    filename: string;
    rawText: string;
    updatedAt: string;
  } | null;
  aiEvaluation: {
    scoreOutOf50: number;
    criteriaRows: AiCriterionScoreRow[];
    overallSummary: string;
    strengths: string[];
    improvements: string[];
    modelUsed: string;
    analyzedAt: string;
  } | null;
};

function makeMockRows(scores: number[], topic: string): AiCriterionScoreRow[] {
  return AI_EVALUATION_CRITERIA.map((c, idx) => ({
    id: c.id,
    name: c.name,
    score: scores[idx] ?? 3.5,
    maxScore: c.maxScore,
    reasoning: `Evaluated ${c.name.toLowerCase()} for "${topic}" based on the submitted report architecture, feasibility, and validation evidence.`,
  }));
}

function buildInitialMockGroups(): MockGroupRecord[] {
  const nowIso = new Date().toISOString();

  const specs: Array<{
    code: string;
    title: string;
    domain: string;
    guide: string;
    cgpa: number;
    phases: { R0: number | null; P1: number | null; P2: number | null };
    reportText: string | null;
    reportFile: string | null;
    aiScores: number[] | null;
    summary?: string;
  }> = [
    {
      code: "CSE-G01",
      title: "Federated Learning Framework for Privacy-Preserving Diabetic Retinopathy Screening",
      domain: "Healthcare AI",
      guide: "Dr. Meenakshi Rao",
      cgpa: 9.32,
      phases: { R0: 9.2, P1: 9.4, P2: 9.5 },
      reportFile: "CSE-G01-Final-Report.pdf",
      reportText:
        "Title: Federated Learning Framework for Privacy-Preserving Diabetic Retinopathy Screening. Abstract: We implement a Flower-based federated CNN pipeline across 4 simulated hospital nodes using differential privacy (epsilon=2.1) and EfficientNet-B3. Evaluation on APTOS-2019 achieved 93.4% macro-F1 without centralizing patient fundus scans, reducing cross-site bandwidth by 61%.",
      aiScores: [4.8, 4.9, 4.4, 4.7, 4.6, 4.7, 4.6, 4.8, 4.5, 4.6],
      summary:
        "Strong clinical relevance with solid federated privacy guarantees, quantitative APTOS benchmarks, and reproducible deployment notes.",
    },
    {
      code: "CSE-G02",
      title: "Edge-Deployable Sign Language to Regional Speech Translator using MediaPipe & Quantized Transformers",
      domain: "Computer Vision & Accessibility",
      guide: "Prof. Arvind Kulkarni",
      cgpa: 9.11,
      phases: { R0: 9.0, P1: 9.1, P2: 9.2 },
      reportFile: "CSE-G02-Project-Report.pdf",
      reportText:
        "Real-time ISL/ASL gesture recognition using MediaPipe Holistic landmarks and an INT8-quantized temporal transformer running on Raspberry Pi 5 at 28 FPS with offline Kannada/English TTS synthesis.",
      aiScores: [4.6, 4.9, 4.7, 4.5, 4.5, 4.4, 4.5, 4.5, 4.2, 4.4],
      summary:
        "High societal utility and practical offline availability on low-cost edge hardware, backed by latency and accuracy benchmarks.",
    },
    {
      code: "CSE-G03",
      title: "Automated Smart Grid Micro-Outage Localization with Graph Neural Networks",
      domain: "IoT & Cyber-Physical Systems",
      guide: "Dr. Suresh Babu",
      cgpa: 8.94,
      phases: { R0: 8.8, P1: 9.0, P2: 9.0 },
      reportFile: "CSE-G03-Thesis.pdf",
      reportText:
        "Graph Attention Network modeling smart-meter voltage sags over IEEE 33-bus topology to localize micro-outages within 1.8 seconds and 94.1% node-level accuracy.",
      aiScores: [4.7, 4.6, 4.1, 4.6, 4.4, 4.5, 4.4, 4.5, 4.3, 4.3],
      summary:
        "Technically rigorous GNN formulation over IEEE bus data with clear baseline comparisons.",
    },
    {
      code: "CSE-G04",
      title: "Zero-Knowledge Credential Verification Portal for University Transcripts",
      domain: "Cybersecurity & Blockchain",
      guide: "Prof. Kavitha N",
      cgpa: 8.88,
      phases: { R0: 8.7, P1: 8.8, P2: 8.9 },
      reportFile: "CSE-G04-ZK-Report.pdf",
      reportText:
        "Uses Circom zk-SNARK circuits to prove CGPA thresholds and degree validity without exposing raw semester transcripts; gas-optimized verifier contracts benchmarked on Sepolia.",
      aiScores: [4.7, 4.3, 4.2, 4.6, 4.4, 4.4, 4.3, 4.2, 4.1, 4.3],
      summary:
        "High cryptographic difficulty and strong privacy design; broader institutional adoption details can be expanded.",
    },
    {
      code: "CSE-G05",
      title: "Multilingual Agricultural Pest Triage Assistant with Offline Vector Retrieval",
      domain: "Applied NLP & Edge AI",
      guide: "Dr. Anitha S",
      cgpa: 8.76,
      phases: { R0: 8.5, P1: 8.6, P2: 8.8 },
      reportFile: "CSE-G05-Report.pdf",
      reportText:
        "Combines MobileNetV3 leaf disease classification with an offline SQLite-vec agricultural advisory RAG index in Kannada and Hindi, tested with 45 farmers.",
      aiScores: [4.2, 4.8, 4.7, 4.2, 4.3, 4.1, 4.2, 4.3, 4.0, 4.2],
      summary:
        "Excellent real-world availability and field validation in low-connectivity rural environments.",
    },
    {
      code: "CSE-G06",
      title: "Kubernetes eBPF Anomaly Detector for Container Escape Prevention",
      domain: "Cloud & Systems Security",
      guide: "Dr. Rajeshwar Hegde",
      cgpa: 9.02,
      phases: { R0: 8.4, P1: 8.7, P2: 8.6 },
      reportFile: "CSE-G06-eBPF-Report.pdf",
      reportText:
        "Kernel-level syscall tracing using eBPF probes and isolation forests detecting container escape exploits under 40ms with <2.4% CPU overhead.",
      aiScores: [4.8, 4.4, 4.0, 4.5, 4.2, 4.5, 4.4, 4.3, 4.1, 4.0],
      summary:
        "Deep systems engineering using kernel eBPF probes with low overhead measurements.",
    },
    {
      code: "CSE-G07",
      title: "Adaptive Traffic Signal Controller using Multi-Agent Deep Reinforcement Learning",
      domain: "Reinforcement Learning & Smart Cities",
      guide: "Prof. Deepak M",
      cgpa: 8.61,
      phases: { R0: 8.3, P1: 8.4, P2: 8.5 },
      reportFile: "CSE-G07-MARL-Report.pdf",
      reportText:
        "SUMO traffic simulator benchmark across 6 Bengaluru junctions using PPO-based multi-agent control, reducing average queue waiting time by 27.5%.",
      aiScores: [4.4, 4.5, 3.8, 4.1, 4.2, 4.1, 4.0, 4.4, 4.0, 4.1],
      summary:
        "Well-simulated traffic RL results in SUMO; physical signal controller integration remains future work.",
    },
    {
      code: "CSE-G08",
      title: "Automated Code Review & Vulnerability Patching Agent for Pull Requests",
      domain: "Developer Tools & LLMs",
      guide: "Prof. Sneha Patil",
      cgpa: 8.54,
      phases: { R0: 8.1, P1: 8.2, P2: 8.4 },
      reportFile: "CSE-G08-PR-Agent.pdf",
      reportText:
        "AST-guided static analysis paired with LLM patch verification inside GitHub Actions; benchmarked against OWASP Juice Shop with 81% true-positive fix rate.",
      aiScores: [4.1, 4.4, 4.5, 3.9, 4.2, 4.2, 4.2, 4.0, 3.8, 4.1],
      summary:
        "High developer usability and CI/CD availability with solid AST pre-filtering.",
    },
    {
      code: "CSE-G09",
      title: "Low-Cost Acoustic Leak Detection in Municipal Water Pipelines using TinyML",
      domain: "Embedded Systems & TinyML",
      guide: "Dr. Meenakshi Rao",
      cgpa: 8.71,
      phases: { R0: 8.8, P1: 8.9, P2: 9.0 },
      reportFile: "CSE-G09-TinyML-Report.pdf",
      reportText:
        "Title: Low-Cost Acoustic Leak Detection in Municipal Water Pipelines using TinyML. Hardware: ESP32-S3 with INMP441 MEMS microphone running a quantized 1D-CNN (84 KB RAM). Tested across 120m PVC testbed detecting 0.5 L/min leaks with 91.2% F1-score, 14-day solar battery autonomy, and LoRaWAN telemetry alerts.",
      aiScores: null, // Ready for live Gemini analysis!
    },
    {
      code: "CSE-G10",
      title: "Explainable Credit Risk Scoring Engine for Micro-Finance Cooperatives",
      domain: "FinTech & Explainable AI",
      guide: "Prof. Arvind Kulkarni",
      cgpa: 8.42,
      phases: { R0: 8.2, P1: 8.4, P2: 8.3 },
      reportFile: "CSE-G10-XAI-Report.pdf",
      reportText:
        "Title: Explainable Credit Risk Scoring Engine for Micro-Finance Cooperatives. Combines XGBoost with SHAP waterfall explanations and fairness auditing (disparate impact ratio 0.94) on 18,000 anonymized cooperative loan records, packaged as a lightweight Docker web app.",
      aiScores: null, // Ready for live Gemini analysis!
    },
    {
      code: "CSE-G11",
      title: "Campus Energy Peak-Shaving Scheduler using Forecasting & Battery Dispatch",
      domain: "Sustainable Computing",
      guide: "Dr. Suresh Babu",
      cgpa: 8.25,
      phases: { R0: 7.8, P1: 8.0, P2: null },
      reportFile: null,
      reportText: null,
      aiScores: null,
    },
    {
      code: "CSE-G12",
      title: "Interactive SQL Query Optimizer Visualizer for Undergraduate DBMS Labs",
      domain: "EdTech & Systems",
      guide: "Prof. Kavitha N",
      cgpa: 8.18,
      phases: { R0: 7.9, P1: 8.1, P2: 8.0 },
      reportFile: "CSE-G12-SQLViz-Report.pdf",
      reportText:
        "Parses PostgreSQL EXPLAIN ANALYZE JSON plans into interactive operator trees showing join cost, index scan selectivity, and rewrite suggestions; evaluated with 60 second-year students.",
      aiScores: [3.8, 4.2, 4.6, 3.7, 4.1, 4.0, 3.9, 3.8, 3.6, 4.0],
      summary:
        "Immediately deployable educational tool with clear student usability evaluation.",
    },
  ];

  return specs.map((item, idx) => {
    const { rows, scoreOutOf50 } = item.aiScores
      ? {
          rows: makeMockRows(item.aiScores, item.title),
          scoreOutOf50:
            Math.round(item.aiScores.reduce((a, b) => a + b, 0) * 100) / 100,
        }
      : { rows: [], scoreOutOf50: 0 };

    return {
      groupId: `mock-group-${idx + 1}`,
      groupCode: item.code,
      projectTitle: item.title,
      domainName: item.domain,
      problemStatement: item.reportText ?? item.title,
      guideName: item.guide,
      avgCgpa: item.cgpa,
      members: [
        { usn: `1BY22CS${String(idx * 4 + 1).padStart(3, "0")}`, fullName: `Student ${idx * 4 + 1}` },
        { usn: `1BY22CS${String(idx * 4 + 2).padStart(3, "0")}`, fullName: `Student ${idx * 4 + 2}` },
        { usn: `1BY22CS${String(idx * 4 + 3).padStart(3, "0")}`, fullName: `Student ${idx * 4 + 3}` },
        { usn: `1BY22CS${String(idx * 4 + 4).padStart(3, "0")}`, fullName: `Student ${idx * 4 + 4}` },
      ],
      phaseScores: item.phases,
      report:
        item.reportFile && item.reportText
          ? {
              filename: item.reportFile,
              rawText: item.reportText,
              updatedAt: nowIso,
            }
          : null,
      aiEvaluation: item.aiScores
        ? {
            scoreOutOf50,
            criteriaRows: rows,
            overallSummary: item.summary ?? "",
            strengths: [
              "Clear problem alignment with measurable engineering metrics",
              "Strong practical feasibility and structured validation",
            ],
            improvements: [
              "Include broader ablation / stress-test comparison tables",
              "Document deployment security and failure recovery paths",
            ],
            modelUsed: "gemini-2.5-flash (mock seed)",
            analyzedAt: nowIso,
          }
        : null,
    };
  });
}

const globalForMock = globalThis as unknown as {
  __campusHereMockLeaderboard?: MockGroupRecord[];
};

function getStore(): MockGroupRecord[] {
  if (!globalForMock.__campusHereMockLeaderboard) {
    globalForMock.__campusHereMockLeaderboard = buildInitialMockGroups();
  }
  return globalForMock.__campusHereMockLeaderboard;
}

export function getMockLeaderboardPayload(): LeaderboardPayload {
  const groups = getStore();

  const unsorted: LeaderboardEntry[] = groups.map((group) => {
    const guideScores = [
      group.phaseScores.R0,
      group.phaseScores.P1,
      group.phaseScores.P2,
    ].filter((s): s is number => typeof s === "number");

    const combined = computeCombinedLeaderboardScore({
      aiScoreOutOf50: group.aiEvaluation?.scoreOutOf50 ?? null,
      guideEvaluationScores: guideScores,
    });

    return {
      rank: 0,
      groupId: group.groupId,
      groupCode: group.groupCode,
      projectTitle: group.projectTitle,
      domainName: group.domainName,
      guideName: group.guideName,
      avgCgpa: group.avgCgpa,
      memberCount: group.members.length,
      members: group.members,
      hasReport: Boolean(group.report),
      reportFilename: group.report?.filename ?? null,
      reportUpdatedAt: group.report?.updatedAt ?? null,
      aiScoreOutOf50: combined.aiScoreOutOf50,
      hasAiScore: combined.hasAiScore,
      aiAnalyzedAt: group.aiEvaluation?.analyzedAt ?? null,
      aiModelUsed: group.aiEvaluation?.modelUsed ?? null,
      aiSummary: group.aiEvaluation?.overallSummary ?? null,
      aiStrengths: group.aiEvaluation?.strengths ?? [],
      aiImprovements: group.aiEvaluation?.improvements ?? [],
      aiCriteriaRows: group.aiEvaluation?.criteriaRows ?? [],
      guideAvgOutOf10: combined.guideAvgOutOf10,
      guideScoreOutOf50: combined.guideScoreOutOf50,
      hasGuideScore: combined.hasGuideScore,
      phaseScores: group.phaseScores,
      evaluationCount: guideScores.length,
      combinedScoreOutOf100: combined.combinedScoreOutOf100,
      scoringStatus: combined.status,
    };
  });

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

  const ranked = sorted.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
  const top10 = ranked.slice(0, 10);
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
    cycleId: "mock-cycle-2025-26-major",
    cycleName: "2025–26 · Major Projects (Mock Data)",
    top10,
    allEntries: ranked,
    summary: {
      totalGroups: ranked.length,
      reportsUploaded: ranked.filter((e) => e.hasReport).length,
      aiAnalyzedCount: ranked.filter((e) => e.hasAiScore).length,
      guideEvaluatedCount: ranked.filter((e) => e.hasGuideScore).length,
      completeScoredCount: ranked.filter((e) => e.scoringStatus === "COMPLETE")
        .length,
      topCombinedScore: top10[0]?.combinedScoreOutOf100 ?? 0,
      averageCombinedScore: avgCombined,
    },
  };
}

export function saveMockReport(options: {
  groupId: string;
  filename: string;
  rawText: string;
}) {
  const store = getStore();
  const group = store.find((g) => g.groupId === options.groupId);
  if (!group) return null;

  const updatedAt = new Date().toISOString();
  group.report = {
    filename: options.filename,
    rawText: options.rawText.trim(),
    updatedAt,
  };

  return {
    id: `mock-report-${group.groupId}`,
    groupId: group.groupId,
    filename: group.report.filename,
    extractedChars: group.report.rawText.length,
    updatedAt,
  };
}

function deterministicMockEvaluation(group: MockGroupRecord) {
  const textLen = group.report?.rawText.length ?? 0;
  const base = Math.min(4.6, Math.max(3.6, 3.6 + (textLen % 10) * 0.1));
  const rawRows = AI_EVALUATION_CRITERIA.map((criterion, idx) => {
    const jitter = ((idx % 3) - 1) * 0.2;
    return {
      id: criterion.id,
      score: Math.round(Math.max(2.5, Math.min(5, base + jitter)) * 10) / 10,
      reasoning: `Mock preview analysis for "${group.projectTitle}" evaluated ${criterion.name.toLowerCase()} from ${group.report?.filename ?? "report text"} (${textLen} chars).`,
    };
  });

  const { rows, scoreOutOf50 } = normalizeAiCriteriaRows(rawRows);
  return {
    rows,
    scoreOutOf50,
    overallSummary: `Simulated 10-criteria assessment for "${group.projectTitle}" (no Gemini API key supplied; enter your Google AI Studio key above for live Gemini scoring).`,
    strengths: [
      "Well-defined problem statement and domain relevance",
      "Solid report content extracted for rubric evaluation",
    ],
    improvements: [
      "Run with your Google AI Studio API key for deep semantic report critique",
    ],
    modelUsed: "mock-simulator",
  };
}

export async function analyzeMockGroup(options: {
  groupId: string;
  apiKeyOverride?: string;
  simulate?: boolean;
}) {
  const store = getStore();
  const group = store.find((g) => g.groupId === options.groupId);
  if (!group) {
    throw new Error("Mock group not found.");
  }
  if (!group.report?.rawText.trim()) {
    throw new Error(
      `Group ${group.groupCode} has no uploaded report yet. Upload a PDF or paste report text first.`,
    );
  }

  const hasKey = Boolean(
    options.apiKeyOverride?.trim() || process.env.GEMINI_API_KEY?.trim(),
  );

  const analysis =
    hasKey && !options.simulate
      ? await analyzeWithGemini({
          projectTitle: group.projectTitle,
          domainName: group.domainName,
          problemStatement: group.problemStatement,
          reportText: group.report.rawText,
          apiKeyOverride: options.apiKeyOverride,
        })
      : deterministicMockEvaluation(group);

  const analyzedAt = new Date().toISOString();
  group.aiEvaluation = {
    scoreOutOf50: analysis.scoreOutOf50,
    criteriaRows: analysis.rows,
    overallSummary: analysis.overallSummary,
    strengths: analysis.strengths,
    improvements: analysis.improvements,
    modelUsed: analysis.modelUsed,
    analyzedAt,
  };

  return {
    id: `mock-ai-${group.groupId}`,
    groupId: group.groupId,
    groupCode: group.groupCode,
    projectTitle: group.projectTitle,
    criteriaRows: analysis.rows,
    scoreOutOf50: analysis.scoreOutOf50,
    overallSummary: analysis.overallSummary,
    strengths: analysis.strengths,
    improvements: analysis.improvements,
    modelUsed: analysis.modelUsed,
    analyzedAt,
  };
}
