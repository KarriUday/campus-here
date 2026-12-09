import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApi } from "@/lib/rbac";
import { badRequest, notFound } from "@/server/http";

const ToggleHodSchema = z.object({
  facultyId: z.string().min(1),
  isHod: z.boolean(),
});

export async function PATCH(request: Request) {
  const auth = await requireApi(["ADMIN"]);
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = ToggleHodSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest(parsed.error.issues[0]?.message ?? "Invalid payload.");
  }

  const existing = await prisma.faculty.findUnique({
    where: { id: parsed.data.facultyId },
    select: { id: true },
  });
  if (!existing) return notFound("Faculty record not found.");

  const updated = await prisma.faculty.update({
    where: { id: parsed.data.facultyId },
    data: { isHod: parsed.data.isHod },
    select: { id: true, fullName: true, isHod: true },
  });

  return NextResponse.json({ faculty: updated });
}
