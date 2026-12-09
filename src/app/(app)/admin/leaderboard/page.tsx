import type { Metadata } from "next";
import { Card, CardBody } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { LeaderboardPanel } from "@/components/leaderboard/leaderboard-panel";
import { getSelectedCycle } from "@/lib/cycle";
import { requirePage } from "@/lib/rbac";
import { getCycleLeaderboard } from "@/server/services/leaderboard";

export const metadata: Metadata = { title: "AI Score & Leaderboard" };

export default async function AdminLeaderboardPage() {
  await requirePage(["ADMIN"]);
  const cycle = await getSelectedCycle();

  if (!cycle) {
    return (
      <>
        <PageHeader title="Branch Leaderboard" role="Admin" />
        <Card>
          <CardBody>
            <p className="text-ink-secondary text-sm">No cycle selected.</p>
          </CardBody>
        </Card>
      </>
    );
  }

  const data = await getCycleLeaderboard(cycle.id, cycle.name);

  return (
    <>
      <PageHeader
        title="Branch Leaderboard"
        subtitle="Top 10 projects combining 50% Google AI Studio report analysis (10 rows) and 50% guide review marks."
        cycleName={cycle.name}
        role="Admin"
      />
      <LeaderboardPanel
        initialData={data}
        hasServerApiKey={Boolean(process.env.GEMINI_API_KEY?.trim())}
        canExport
      />
    </>
  );
}
