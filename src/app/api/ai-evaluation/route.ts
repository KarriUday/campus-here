import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApi } from "@/lib/rbac";
import { badRequest, notFound, resolveCycle } from "@/server/http";
import {
  AiEvaluationError,
  runAndSaveAiEvaluation,
} from "@/server/services/ai-evaluation";

const AnalyzeSchema = z.object({
  groupId: z.string().min(1),
  reportText: z.string().max(100_000).optional(),
  apiKey: z.string().max(500).optional(),
  model: z.string().max(100).optional(),
});

async function canRunAiForGroup(options: {
  role: string;
  facultyId?: string;
  groupId: string;
}): Promise<boolean> {
  if (options.role === "ADMIN") return true;
  if (options.role === "FACULTY" && options.facultyId) {
    const faculty = await prisma.faculty.findUnique({
      where: { id: options.facultyId },
      select: { isHod: true },
    });
    if (faculty?.isHod) return true;

    const allocation = await prisma.allocation.findFirst({
      where: {
        groupId: options.groupId,
        facultyId: options.facultyId,
        status: "ALLOCATED",
      },
      select: { id: true },
    });
    return Boolean(allocation);
  }
  return false;
}

export async function GET(request: Request) {
  const auth = await requireApi(["ADMIN", "FACULTY"]);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const groupId = url.searchParams.get("groupId");

  if (groupId) {
    const allowed = await canRunAiForGroup({
      role: auth.session.role,
      facultyId: auth.session.facultyId,
      groupId,
    });
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const evaluation = await prisma.aiEvaluation.findUnique({
      where: { groupId },
    });
    return NextResponse.json({
      evaluation: evaluation
        ? {
            ...evaluation,
            scoreOutOf50: Number(evaluation.scoreOutOf50),
          }
        : null,
    });
  }

  const cycle = await resolveCycle(request);
  if (!cycle) return badRequest("No project cycle is selected.");

  const list = await prisma.aiEvaluation.findMany({
    where: { cycleId: cycle.id },
    orderBy: { scoreOutOf50: "desc" },
    include: {
      group: { select: { code: true } },
    },
  });

  return NextResponse.json({
    hasServerApiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    evaluations: list.map((item) => ({
      ...item,
      groupCode: item.group.code,
      scoreOutOf50: Number(item.scoreOutOf50),
    })),
  });
}

export async function POST(request: Request) {
  const auth = await requireApi(["ADMIN", "FACULTY"]);
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = AnalyzeSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest(parsed.error.issues[0]?.message ?? "Invalid payload.");
  }

  const group = await prisma.group.findUnique({
    where: { id: parsed.data.groupId },
    select: { id: true },
  });
  if (!group) return notFound("Group not found.");

  const allowed = await canRunAiForGroup({
    role: auth.session.role,
    facultyId: auth.session.facultyId,
    groupId: group.id,
  });
  if (!allowed) {
    return NextResponse.json(
      { error: "Only Admin, HOD, or the assigned guide can run AI evaluation." },
      { status: 403 },
    );
  }

  try {
    const result = await runAndSaveAiEvaluation({
      groupId: group.id,
      analyzedById: auth.session.userId,
      reportTextOverride: parsed.data.reportText,
      apiKeyOverride: parsed.data.apiKey,
      modelOverride: parsed.data.model,
    });
    return NextResponse.json({ evaluation: result });
  } catch (error) {
    if (error instanceof AiEvaluationError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }
    throw error;
  }
}
