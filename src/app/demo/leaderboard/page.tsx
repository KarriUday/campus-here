import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ToastProvider } from "@/components/ui/toast";
import { PageHeader } from "@/components/ui/page-header";
import { LeaderboardPanel } from "@/components/leaderboard/leaderboard-panel";
import { getMockLeaderboardPayload } from "@/server/mock/leaderboard-mock";

export const metadata: Metadata = {
  title: "Mock Preview · Branch Leaderboard",
};

export const dynamic = "force-dynamic";

export default function DemoLeaderboardPage() {
  if (process.env.MOCK_LEADERBOARD !== "true") {
    notFound();
  }

  const data = getMockLeaderboardPayload();

  return (
    <ToastProvider>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="border-border-subtle bg-surface-raised shadow-card mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="bg-warning-soft text-warning-ink rounded-full px-3 py-1 font-semibold">
              Mock Data Preview Mode
            </span>
            <span className="text-ink-secondary">
              Running locally on 12 sample CSE projects — your deployed database is untouched.
            </span>
          </div>
          <Link
            href="/"
            className="text-ink-secondary hover:text-ink inline-flex items-center gap-1.5 text-xs font-medium"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Back to Home
          </Link>
        </div>

        <PageHeader
          title="Branch Leaderboard"
          subtitle="Top 10 projects combining 50% Google AI Studio report analysis (10 rows) and 50% teacher/guide review marks."
          cycleName={data.cycleName}
          role="HOD & Admin Preview"
        />

        <LeaderboardPanel
          initialData={data}
          hasServerApiKey={Boolean(process.env.GEMINI_API_KEY?.trim())}
          canExport={false}
          endpoints={{
            leaderboard: "/api/demo/leaderboard",
            aiEvaluation: "/api/demo/ai-evaluation",
            projectReport: "/api/demo/report",
          }}
        />
      </div>
    </ToastProvider>
  );
}
