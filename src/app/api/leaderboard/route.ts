import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApi } from "@/lib/rbac";
import { badRequest, resolveCycle } from "@/server/http";
import { getCycleLeaderboard } from "@/server/services/leaderboard";

export async function GET(request: Request) {
  const auth = await requireApi(["ADMIN", "FACULTY"]);
  if (!auth.ok) return auth.response;

  // Faculty callers must be designated HOD (admins always have access).
  if (auth.session.role === "FACULTY") {
    const faculty = auth.session.facultyId
      ? await prisma.faculty.findUnique({
          where: { id: auth.session.facultyId },
          select: { isHod: true },
        })
      : null;
    if (!faculty?.isHod) {
      return NextResponse.json(
        { error: "Leaderboard access is restricted to Admin and HOD." },
        { status: 403 },
      );
    }
  }

  const cycle = await resolveCycle(request);
  if (!cycle) return badRequest("No project cycle is selected.");

  const payload = await getCycleLeaderboard(cycle.id, cycle.name);
  return NextResponse.json({
    ...payload,
    hasServerApiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
  });
}
