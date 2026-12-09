import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApi } from "@/lib/rbac";
import { badRequest, notFound, resolveCycle } from "@/server/http";
import {
  extractPdfText,
  MAX_PDF_BYTES,
  ProjectReportError,
  saveProjectReport,
} from "@/server/services/project-reports";

async function canAccessGroupReport(options: {
  role: string;
  studentId?: string;
  facultyId?: string;
  groupId: string;
}): Promise<boolean> {
  if (options.role === "ADMIN") return true;

  if (options.role === "STUDENT") {
    if (!options.studentId) return false;
    const member = await prisma.groupMember.findFirst({
      where: { groupId: options.groupId, studentId: options.studentId },
      select: { id: true },
    });
    return Boolean(member);
  }

  if (options.role === "FACULTY") {
    if (!options.facultyId) return false;
    const faculty = await prisma.faculty.findUnique({
      where: { id: options.facultyId },
      select: { isHod: true },
    });
    if (faculty?.isHod) return true;

    const alloc = await prisma.allocation.findFirst({
      where: {
        groupId: options.groupId,
        facultyId: options.facultyId,
        status: "ALLOCATED",
      },
      select: { id: true },
    });
    return Boolean(alloc);
  }

  return false;
}

export async function GET(request: Request) {
  const auth = await requireApi(["ADMIN", "FACULTY", "STUDENT"]);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const groupId = url.searchParams.get("groupId");

  let targetGroupId = groupId;
  if (!targetGroupId && auth.session.role === "STUDENT") {
    const cycle = await resolveCycle(request);
    if (!cycle || !auth.session.studentId) {
      return badRequest("No cycle or student profile found.");
    }
    const membership = await prisma.groupMember.findFirst({
      where: { cycleId: cycle.id, studentId: auth.session.studentId },
      select: { groupId: true },
    });
    targetGroupId = membership?.groupId ?? null;
  }

  if (!targetGroupId) {
    return NextResponse.json({ report: null });
  }

  const allowed = await canAccessGroupReport({
    role: auth.session.role,
    studentId: auth.session.studentId,
    facultyId: auth.session.facultyId,
    groupId: targetGroupId,
  });
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const report = await prisma.projectReport.findUnique({
    where: { groupId: targetGroupId },
    select: {
      id: true,
      groupId: true,
      filename: true,
      extractedChars: true,
      rawText: true,
      updatedAt: true,
      uploadedBy: { select: { name: true } },
    },
  });

  if (!report) {
    return NextResponse.json({ report: null });
  }

  return NextResponse.json({
    report: {
      id: report.id,
      groupId: report.groupId,
      filename: report.filename,
      extractedChars: report.extractedChars,
      textPreview: report.rawText.slice(0, 2000),
      updatedAt: report.updatedAt.toISOString(),
      uploadedBy: report.uploadedBy.name,
    },
  });
}

export async function POST(request: Request) {
  const auth = await requireApi(["ADMIN", "FACULTY", "STUDENT"]);
  if (!auth.ok) return auth.response;

  const contentType = request.headers.get("content-type") ?? "";
  let groupId: string | null = null;
  let filename = "project-report.txt";
  let rawText = "";
  let fileBytes: Uint8Array | undefined;
  let mimeType: string | undefined;

  try {
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const rawGroupId = form.get("groupId");
      if (typeof rawGroupId === "string" && rawGroupId.trim()) {
        groupId = rawGroupId.trim();
      }
      const file = form.get("file");
      const pasted = form.get("text");

      if (file && typeof file !== "string") {
        if (file.size > MAX_PDF_BYTES) {
          return badRequest(
            `Report PDF is larger than ${MAX_PDF_BYTES / 1024 / 1024}MB.`,
          );
        }
        const lower = file.name.toLowerCase();
        if (!lower.endsWith(".pdf") && !lower.endsWith(".txt")) {
          return badRequest("Please upload a .pdf or .txt project report.");
        }
        filename = file.name;
        mimeType = file.type || "application/pdf";
        fileBytes = new Uint8Array(await file.arrayBuffer());
        if (lower.endsWith(".txt")) {
          rawText = new TextDecoder().decode(fileBytes);
        } else {
          rawText = await extractPdfText(fileBytes);
        }
      }

      if (typeof pasted === "string" && pasted.trim()) {
        rawText = pasted.trim();
        if (!fileBytes) filename = "pasted-report.txt";
      }
    } else {
      const body = await request.json().catch(() => null);
      if (!body || typeof body.text !== "string" || !body.text.trim()) {
        return badRequest("Provide a PDF file or paste the project report text.");
      }
      groupId = typeof body.groupId === "string" ? body.groupId.trim() : null;
      rawText = body.text.trim();
      if (typeof body.filename === "string" && body.filename.trim()) {
        filename = body.filename.trim();
      }
    }

    if (!groupId && auth.session.role === "STUDENT" && auth.session.studentId) {
      const cycle = await resolveCycle(request);
      if (cycle) {
        const membership = await prisma.groupMember.findFirst({
          where: { cycleId: cycle.id, studentId: auth.session.studentId },
          select: { groupId: true },
        });
        groupId = membership?.groupId ?? null;
      }
    }

    if (!groupId) {
      return badRequest("Group ID is required.");
    }

    const group = await prisma.group.findUnique({
      where: { id: groupId },
      select: { id: true, cycleId: true },
    });
    if (!group) return notFound("Group not found.");

    const allowed = await canAccessGroupReport({
      role: auth.session.role,
      studentId: auth.session.studentId,
      facultyId: auth.session.facultyId,
      groupId: group.id,
    });
    if (!allowed) {
      return NextResponse.json(
        { error: "You do not have permission to upload a report for this group." },
        { status: 403 },
      );
    }

    const saved = await saveProjectReport({
      cycleId: group.cycleId,
      groupId: group.id,
      uploadedById: auth.session.userId,
      filename,
      rawText,
      fileBytes,
      mimeType,
    });

    return NextResponse.json({ report: saved });
  } catch (error) {
    if (error instanceof ProjectReportError || error instanceof Error) {
      const status =
        error instanceof ProjectReportError ? error.status : 400;
      return NextResponse.json({ error: error.message }, { status });
    }
    throw error;
  }
}
