import type { Metadata } from "next";
import { ShieldAlert } from "lucide-react";
import { Card, CardBody } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { LeaderboardPanel } from "@/components/leaderboard/leaderboard-panel";
import { getSelectedCycle } from "@/lib/cycle";
import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/rbac";
import { getCycleLeaderboard } from "@/server/services/leaderboard";

export const metadata: Metadata = { title: "Branch Leaderboard (HOD)" };

export default async function FacultyLeaderboardPage() {
  const session = await requirePage(["FACULTY"]);
  const cycle = await getSelectedCycle();
  const facultyId = session.facultyId;

  if (!cycle || !facultyId) {
    return (
      <>
        <PageHeader title="Branch Leaderboard" role="Faculty / HOD" />
        <Card>
          <CardBody>
            <p className="text-ink-secondary text-sm">
              This account is not linked to a faculty record or active cycle.
            </p>
          </CardBody>
        </Card>
      </>
    );
  }

  const faculty = await prisma.faculty.findUnique({
    where: { id: facultyId },
    select: { isHod: true, fullName: true },
  });

  if (!faculty?.isHod) {
    return (
      <>
        <PageHeader
          title="Branch Leaderboard"
          subtitle="Top 10 projects of the branch — restricted to HOD and Admin."
          cycleName={cycle.name}
          role="Faculty"
        />
        <Card>
          <CardBody>
            <EmptyState
              icon={<ShieldAlert className="size-6" aria-hidden />}
              title="HOD Access Required"
              description="The branch-wide Top 10 project leaderboard is visible only to Administrators and Faculty designated as HOD. Ask an Admin to enable HOD access for your profile under Admin → Faculty."
            />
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
        role="HOD"
      />
      <LeaderboardPanel
        initialData={data}
        hasServerApiKey={Boolean(process.env.GEMINI_API_KEY?.trim())}
        canExport={false}
      />
    </>
  );
}
