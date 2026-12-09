"use client";

import {
  Award,
  Eye,
  FileUp,
  KeyRound,
  Search,
  Sparkles,
  Trophy,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, StatCard } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { Input, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { ExportButton } from "@/components/reports/export-button";
import type { LeaderboardEntry, LeaderboardPayload } from "@/server/services/leaderboard";

function formatScore(value: number, active: boolean, max: number) {
  if (!active) return "—";
  return `${value.toFixed(2)} / ${max}`;
}

const DEFAULT_ENDPOINTS = {
  leaderboard: "/api/leaderboard",
  aiEvaluation: "/api/ai-evaluation",
  projectReport: "/api/reports/project",
};

export function LeaderboardPanel({
  initialData,
  hasServerApiKey,
  canExport = true,
  endpoints = DEFAULT_ENDPOINTS,
}: {
  initialData: LeaderboardPayload;
  hasServerApiKey: boolean;
  canExport?: boolean;
  endpoints?: {
    leaderboard: string;
    aiEvaluation: string;
    projectReport: string;
  };
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [data, setData] = useState<LeaderboardPayload>(initialData);
  const [search, setSearch] = useState("");
  const [apiKeyOverride, setApiKeyOverride] = useState("");
  const [showKeyBox, setShowKeyBox] = useState(!hasServerApiKey);

  const [selectedEntry, setSelectedEntry] = useState<LeaderboardEntry | null>(
    null,
  );
  const [uploadTarget, setUploadTarget] = useState<LeaderboardEntry | null>(
    null,
  );
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadText, setUploadText] = useState("");
  const [uploading, setUploading] = useState(false);

  const [analyzingGroupId, setAnalyzingGroupId] = useState<string | null>(null);
  const [batchAnalyzing, setBatchAnalyzing] = useState(false);

  async function refreshLeaderboard() {
    const res = await fetch(endpoints.leaderboard, { cache: "no-store" });
    if (res.ok) {
      const next = (await res.json()) as LeaderboardPayload;
      setData(next);
    }
    router.refresh();
  }

  async function handleAnalyzeGroup(entry: LeaderboardEntry) {
    setAnalyzingGroupId(entry.groupId);
    try {
      const res = await fetch(endpoints.aiEvaluation, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupId: entry.groupId,
          apiKey: apiKeyOverride.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({
          tone: "error",
          title: `AI evaluation failed for ${entry.groupCode}`,
          description: json.error ?? "Could not evaluate project.",
        });
        return;
      }

      toast({
        tone: "success",
        title: `${entry.groupCode} evaluated`,
        description: `AI scored ${json.evaluation.scoreOutOf50} / 50 across 10 criteria.`,
      });
      await refreshLeaderboard();
    } finally {
      setAnalyzingGroupId(null);
    }
  }

  async function handleBatchAnalyze() {
    const pending = data.allEntries.filter(
      (entry) =>
        entry.hasReport &&
        !entry.hasAiScore &&
        entry.projectTitle !== "Untitled Project",
    );
    if (pending.length === 0) {
      toast({
        tone: "info",
        title: "Nothing pending",
        description:
          "All groups with an uploaded report and title already have AI scores.",
      });
      return;
    }

    setBatchAnalyzing(true);
    let succeeded = 0;
    let failed = 0;

    try {
      for (const entry of pending) {
        setAnalyzingGroupId(entry.groupId);
        const res = await fetch(endpoints.aiEvaluation, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            groupId: entry.groupId,
            apiKey: apiKeyOverride.trim() || undefined,
          }),
        });
        if (res.ok) {
          succeeded += 1;
        } else {
          failed += 1;
          const err = await res.json().catch(() => null);
          toast({
            tone: "error",
            title: `Stopped on ${entry.groupCode}`,
            description: err?.error ?? "AI request failed.",
          });
          break;
        }
      }

      await refreshLeaderboard();
      if (succeeded > 0) {
        toast({
          tone: failed > 0 ? "warning" : "success",
          title: `Batch AI evaluation finished`,
          description: `Analyzed ${succeeded} project(s)${failed > 0 ? `, ${failed} failed` : ""}.`,
        });
      }
    } finally {
      setAnalyzingGroupId(null);
      setBatchAnalyzing(false);
    }
  }

  async function handleUploadReport(event: FormEvent) {
    event.preventDefault();
    if (!uploadTarget) return;
    if (!uploadFile && !uploadText.trim()) {
      toast({
        tone: "warning",
        title: "Provide a report",
        description: "Upload a PDF/TXT file or paste the project report text.",
      });
      return;
    }

    setUploading(true);
    try {
      const form = new FormData();
      form.set("groupId", uploadTarget.groupId);
      if (uploadFile) form.set("file", uploadFile);
      if (uploadText.trim()) form.set("text", uploadText.trim());

      const res = await fetch(endpoints.projectReport, {
        method: "POST",
        body: form,
      });
      const json = await res.json();
      if (!res.ok) {
        toast({
          tone: "error",
          title: "Upload failed",
          description: json.error ?? "Could not save report.",
        });
        return;
      }

      toast({
        tone: "success",
        title: `Report saved for ${uploadTarget.groupCode}`,
        description: `${json.report.extractedChars.toLocaleString()} characters ready for AI scoring.`,
      });
      setUploadTarget(null);
      setUploadFile(null);
      setUploadText("");
      await refreshLeaderboard();
    } finally {
      setUploading(false);
    }
  }

  const filteredAll = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data.allEntries;
    return data.allEntries.filter(
      (entry) =>
        entry.groupCode.toLowerCase().includes(q) ||
        entry.projectTitle.toLowerCase().includes(q) ||
        (entry.domainName ?? "").toLowerCase().includes(q) ||
        (entry.guideName ?? "").toLowerCase().includes(q),
    );
  }, [data.allEntries, search]);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Top Combined Score"
          value={
            data.summary.topCombinedScore > 0
              ? `${data.summary.topCombinedScore.toFixed(1)}`
              : "—"
          }
          meta="out of 100 (50% AI + 50% Guide)"
          tone="success"
        />
        <StatCard
          label="AI Analyzed"
          value={`${data.summary.aiAnalyzedCount}/${data.summary.totalGroups}`}
          meta="10-row Gemini rubric (/50)"
          tone="info"
        />
        <StatCard
          label="Guide Marks Recorded"
          value={`${data.summary.guideEvaluatedCount}/${data.summary.totalGroups}`}
          meta="R0 / P1 / P2 avg scaled to /50"
          tone="warning"
        />
        <StatCard
          label="Reports Uploaded"
          value={`${data.summary.reportsUploaded}/${data.summary.totalGroups}`}
          meta={`${data.summary.completeScoredCount} fully scored`}
        />
      </div>

      {/* Top 10 Branch Leaderboard */}
      <Card>
        <CardHeader
          title="Top 10 Branch Projects Leaderboard"
          subtitle="Ranked by 50% AI Report Analysis (10 criteria × 5 marks) + 50% Teacher/Guide Review Marks."
          actions={
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowKeyBox((prev) => !prev)}
                icon={<KeyRound className="size-3.5" aria-hidden />}
              >
                {hasServerApiKey ? "API Key Override" : "Set Gemini Key"}
              </Button>
              {canExport && (
                <ExportButton type="leaderboard">Export Excel</ExportButton>
              )}
            </div>
          }
        />
        <CardBody className="space-y-4">
          {showKeyBox && (
            <div className="border-border-subtle bg-surface rounded-xl border p-4">
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-64 flex-1">
                  <Input
                    label="Google AI Studio API Key (for this session)"
                    type="password"
                    value={apiKeyOverride}
                    onChange={(e) => setApiKeyOverride(e.target.value)}
                    placeholder={
                      hasServerApiKey
                        ? "Optional — GEMINI_API_KEY is already configured in .env"
                        : "Paste your AIza... Google AI Studio API key to test immediately"
                    }
                  />
                </div>
                <p className="text-ink-tertiary pb-2 text-xs">
                  {hasServerApiKey
                    ? "Leave blank to use GEMINI_API_KEY from .env."
                    : "Key is sent securely to your local server only for the analysis request."}
                </p>
              </div>
            </div>
          )}

          <DataTable
            rows={data.top10}
            rowKey={(row) => row.groupId}
            showIndex={false}
            emptyTitle="No ranked projects yet"
            emptyDescription="Upload project reports and record guide evaluations to populate the Top 10 branch leaderboard."
            columns={[
              {
                key: "rank",
                header: "Rank",
                render: (row) => (
                  <div className="flex items-center gap-1.5 font-semibold">
                    {row.rank <= 3 ? (
                      <Trophy
                        className={
                          row.rank === 1
                            ? "text-warning-ink size-4"
                            : row.rank === 2
                              ? "text-ink-secondary size-4"
                              : "text-primary size-4"
                        }
                        aria-hidden
                      />
                    ) : (
                      <Award className="text-ink-tertiary size-3.5" aria-hidden />
                    )}
                    <span className="mono">#{row.rank}</span>
                  </div>
                ),
              },
              {
                key: "project",
                header: "Project & Group",
                render: (row) => (
                  <div className="max-w-sm">
                    <p className="text-ink font-medium leading-snug">
                      {row.projectTitle}
                    </p>
                    <p className="text-ink-tertiary mt-0.5 text-xs">
                      <span className="mono">{row.groupCode}</span>
                      {row.domainName ? ` · ${row.domainName}` : ""}
                      {row.guideName ? ` · Guide: ${row.guideName}` : ""}
                    </p>
                  </div>
                ),
              },
              {
                key: "ai",
                header: "AI Score (50%)",
                numeric: true,
                render: (row) => (
                  <span className={row.hasAiScore ? "font-medium" : "text-ink-tertiary"}>
                    {formatScore(row.aiScoreOutOf50, row.hasAiScore, 50)}
                  </span>
                ),
              },
              {
                key: "guide",
                header: "Guide Marks (50%)",
                numeric: true,
                render: (row) => (
                  <div>
                    <span className={row.hasGuideScore ? "font-medium" : "text-ink-tertiary"}>
                      {formatScore(row.guideScoreOutOf50, row.hasGuideScore, 50)}
                    </span>
                    {row.guideAvgOutOf10 !== null && (
                      <p className="text-ink-tertiary text-[11px]">
                        avg {row.guideAvgOutOf10}/10 ({row.evaluationCount} rev)
                      </p>
                    )}
                  </div>
                ),
              },
              {
                key: "combined",
                header: "Total (/100)",
                numeric: true,
                render: (row) => (
                  <Badge
                    tone={
                      row.scoringStatus === "COMPLETE"
                        ? "success"
                        : row.scoringStatus === "PARTIAL"
                          ? "warning"
                          : "neutral"
                    }
                  >
                    <span className="mono font-semibold">
                      {row.combinedScoreOutOf100.toFixed(2)}
                    </span>
                  </Badge>
                ),
              },
              {
                key: "details",
                header: "Breakdown",
                render: (row) => (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setSelectedEntry(row)}
                    icon={<Eye className="size-3.5" aria-hidden />}
                  >
                    10 Rows
                  </Button>
                ),
              },
            ]}
          />
        </CardBody>
      </Card>

      {/* Workbench: Upload reports & run AI scoring across all groups */}
      <Card>
        <CardHeader
          title="All Cycle Projects & AI Evaluation Workbench"
          subtitle="Upload or replace reports for any group and trigger the 10-row Gemini analysis."
          actions={
            <Button
              size="sm"
              loading={batchAnalyzing}
              onClick={handleBatchAnalyze}
              icon={<Sparkles className="size-3.5" aria-hidden />}
            >
              Analyze Pending Reports
            </Button>
          }
        />
        <CardBody className="space-y-4">
          <div className="max-w-md">
            <div className="relative">
              <Search
                className="text-ink-tertiary pointer-events-none absolute top-3.5 left-3.5 size-4"
                aria-hidden
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by group, title, domain, or guide..."
                className="border-border bg-surface-raised text-ink placeholder:text-ink-tertiary focus:border-ink h-11 w-full rounded-xl border pr-4 pl-10 text-sm focus:outline-none"
              />
            </div>
          </div>

          <DataTable
            rows={filteredAll}
            rowKey={(row) => row.groupId}
            emptyTitle="No matching groups"
            emptyDescription="Try clearing the search filter."
            columns={[
              {
                key: "group",
                header: "Group",
                render: (row) => (
                  <div>
                    <span className="mono font-medium">{row.groupCode}</span>
                    <p className="text-ink-tertiary text-xs">
                      {row.memberCount} members · CGPA {row.avgCgpa.toFixed(2)}
                    </p>
                  </div>
                ),
              },
              {
                key: "title",
                header: "Project Title",
                render: (row) => (
                  <div className="max-w-xs">
                    <p className="text-ink font-medium">{row.projectTitle}</p>
                    {row.domainName && (
                      <p className="text-ink-tertiary text-xs">{row.domainName}</p>
                    )}
                  </div>
                ),
              },
              {
                key: "report",
                header: "Report PDF",
                render: (row) =>
                  row.hasReport ? (
                    <Badge tone="success">{row.reportFilename}</Badge>
                  ) : (
                    <Badge tone="neutral">Missing</Badge>
                  ),
              },
              {
                key: "scores",
                header: "AI / Guide / Total",
                numeric: true,
                render: (row) => (
                  <div className="text-xs">
                    <p>
                      AI: <strong>{row.hasAiScore ? row.aiScoreOutOf50.toFixed(1) : "—"}</strong> / 50
                    </p>
                    <p>
                      Guide:{" "}
                      <strong>
                        {row.hasGuideScore ? row.guideScoreOutOf50.toFixed(1) : "—"}
                      </strong>{" "}
                      / 50
                    </p>
                    <p className="text-ink font-semibold">
                      Total: {row.combinedScoreOutOf100.toFixed(1)} / 100
                    </p>
                  </div>
                ),
              },
              {
                key: "actions",
                header: "Actions",
                render: (row) => (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setUploadTarget(row)}
                      icon={<FileUp className="size-3.5" aria-hidden />}
                    >
                      {row.hasReport ? "Report" : "Upload"}
                    </Button>
                    <Button
                      size="sm"
                      disabled={
                        !row.hasReport ||
                        row.projectTitle === "Untitled Project" ||
                        batchAnalyzing
                      }
                      loading={analyzingGroupId === row.groupId}
                      onClick={() => handleAnalyzeGroup(row)}
                      icon={<Sparkles className="size-3.5" aria-hidden />}
                    >
                      {row.hasAiScore ? "Re-analyze" : "Analyze"}
                    </Button>
                    {row.hasAiScore && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedEntry(row)}
                      >
                        View
                      </Button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </CardBody>
      </Card>

      {/* 10-Row AI Breakdown Modal */}
      <Modal
        open={Boolean(selectedEntry)}
        onClose={() => setSelectedEntry(null)}
        size="xl"
        title={
          selectedEntry
            ? `#${selectedEntry.rank} · ${selectedEntry.groupCode} — ${selectedEntry.projectTitle}`
            : "Score Breakdown"
        }
        description={
          selectedEntry
            ? `Guide: ${selectedEntry.guideName ?? "Unallocated"} · Combined Score: ${selectedEntry.combinedScoreOutOf100.toFixed(2)} / 100`
            : undefined
        }
        footer={
          <Button variant="secondary" onClick={() => setSelectedEntry(null)}>
            Close
          </Button>
        }
      >
        {selectedEntry && (
          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="border-border-subtle rounded-xl border p-3.5">
                <p className="label-xs text-ink-tertiary">AI Evaluation (50%)</p>
                <p className="numeral mt-1 text-2xl">
                  {selectedEntry.hasAiScore
                    ? `${selectedEntry.aiScoreOutOf50.toFixed(2)} / 50`
                    : "Pending"}
                </p>
                {selectedEntry.aiModelUsed && (
                  <p className="text-ink-tertiary mt-1 text-xs">
                    Model: {selectedEntry.aiModelUsed}
                  </p>
                )}
              </div>

              <div className="border-border-subtle rounded-xl border p-3.5">
                <p className="label-xs text-ink-tertiary">Guide &amp; Teacher (50%)</p>
                <p className="numeral mt-1 text-2xl">
                  {selectedEntry.hasGuideScore
                    ? `${selectedEntry.guideScoreOutOf50.toFixed(2)} / 50`
                    : "Pending"}
                </p>
                <p className="text-ink-tertiary mt-1 text-xs">
                  R0: {selectedEntry.phaseScores.R0 ?? "—"} · P1:{" "}
                  {selectedEntry.phaseScores.P1 ?? "—"} · P2:{" "}
                  {selectedEntry.phaseScores.P2 ?? "—"} (out of 10)
                </p>
              </div>

              <div className="border-border-subtle bg-surface rounded-xl border p-3.5">
                <p className="label-xs text-ink-tertiary">Combined Final</p>
                <p className="numeral text-primary mt-1 text-2xl">
                  {selectedEntry.combinedScoreOutOf100.toFixed(2)} / 100
                </p>
                <p className="text-ink-tertiary mt-1 text-xs">
                  Avg CGPA: {selectedEntry.avgCgpa.toFixed(2)}
                </p>
              </div>
            </div>

            {selectedEntry.hasAiScore ? (
              <>
                {selectedEntry.aiSummary && (
                  <div className="border-border-subtle rounded-xl border p-4">
                    <p className="label-xs text-ink-tertiary mb-1">
                      AI Overall Assessment
                    </p>
                    <p className="text-ink text-sm leading-relaxed">
                      {selectedEntry.aiSummary}
                    </p>
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="border-border border-b">
                        <th className="label-xs text-ink-tertiary py-2 pr-3 text-left">
                          #
                        </th>
                        <th className="label-xs text-ink-tertiary px-3 py-2 text-left">
                          AI Criterion (10 Rows)
                        </th>
                        <th className="label-xs text-ink-tertiary px-3 py-2 text-right">
                          Score
                        </th>
                        <th className="label-xs text-ink-tertiary px-3 py-2 text-left">
                          AI Reasoning
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedEntry.aiCriteriaRows.map((row, index) => (
                        <tr
                          key={row.id}
                          className="border-border-subtle border-b last:border-b-0"
                        >
                          <td className="index-num py-2.5 pr-3 align-top">
                            {index + 1}
                          </td>
                          <td className="text-ink px-3 py-2.5 align-top font-medium">
                            {row.name}
                          </td>
                          <td className="mono text-ink px-3 py-2.5 text-right align-top font-semibold whitespace-nowrap">
                            {row.score.toFixed(2)} / {row.maxScore}
                          </td>
                          <td className="text-ink-secondary px-3 py-2.5 align-top text-xs leading-relaxed">
                            {row.reasoning}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {(selectedEntry.aiStrengths.length > 0 ||
                  selectedEntry.aiImprovements.length > 0) && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    {selectedEntry.aiStrengths.length > 0 && (
                      <div className="border-border-subtle rounded-xl border p-3.5">
                        <p className="label-xs text-success-ink mb-2">
                          Key Strengths
                        </p>
                        <ul className="text-ink-secondary list-disc space-y-1 pl-4 text-xs">
                          {selectedEntry.aiStrengths.map((item, i) => (
                            <li key={i}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {selectedEntry.aiImprovements.length > 0 && (
                      <div className="border-border-subtle rounded-xl border p-3.5">
                        <p className="label-xs text-warning-ink mb-2">
                          Suggested Improvements
                        </p>
                        <ul className="text-ink-secondary list-disc space-y-1 pl-4 text-xs">
                          {selectedEntry.aiImprovements.map((item, i) => (
                            <li key={i}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <p className="text-ink-secondary text-sm">
                This group has not been analyzed by AI yet. Upload a report PDF
                and click <strong>Analyze</strong> in the workbench below.
              </p>
            )}
          </div>
        )}
      </Modal>

      {/* Upload Report Modal (for Admin/HOD workbench) */}
      <Modal
        open={Boolean(uploadTarget)}
        onClose={() => {
          setUploadTarget(null);
          setUploadFile(null);
          setUploadText("");
        }}
        title={
          uploadTarget
            ? `Upload Project Report · ${uploadTarget.groupCode}`
            : "Upload Report"
        }
        description={uploadTarget?.projectTitle}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setUploadTarget(null)}
              disabled={uploading}
            >
              Cancel
            </Button>
            <Button
              onClick={handleUploadReport}
              loading={uploading}
              icon={<FileUp className="size-3.5" aria-hidden />}
            >
              Save Report
            </Button>
          </>
        }
      >
        <form onSubmit={handleUploadReport} className="space-y-4">
          <div className="border-border-subtle rounded-xl border border-dashed p-4">
            <label className="text-ink flex flex-col gap-2 text-sm font-medium">
              <span>Report File (.pdf or .txt, max 10 MB)</span>
              <input
                type="file"
                accept=".pdf,.txt,application/pdf,text/plain"
                onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                className="text-ink-secondary file:bg-surface file:text-ink block w-full text-xs file:mr-3 file:rounded-full file:border-0 file:px-4 file:py-2 file:text-xs file:font-medium"
              />
            </label>
          </div>
          <Textarea
            label="Or paste report text directly"
            value={uploadText}
            onChange={(e) => setUploadText(e.target.value)}
            placeholder="Paste abstract, problem statement, system architecture, implementation details, and benchmarks..."
            className="min-h-32"
          />
        </form>
      </Modal>
    </div>
  );
}
