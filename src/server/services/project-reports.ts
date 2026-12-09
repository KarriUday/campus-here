import { prisma } from "@/lib/prisma";
import { extractPdfText, MAX_PDF_BYTES } from "@/server/services/calendar";

export class ProjectReportError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = "ProjectReportError";
  }
}

export { extractPdfText, MAX_PDF_BYTES };

export async function saveProjectReport(options: {
  cycleId: string;
  groupId: string;
  uploadedById: string;
  filename: string;
  rawText: string;
  fileBytes?: Uint8Array;
  mimeType?: string;
}) {
  const trimmedText = options.rawText.trim();
  if (!trimmedText) {
    throw new ProjectReportError(
      "No text could be extracted from that report. If it is a scanned PDF, paste the report text instead.",
      400,
    );
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.projectReport.findUnique({
      where: { groupId: options.groupId },
      select: { id: true, fileId: true },
    });

    let fileId: string | undefined;
    if (options.fileBytes) {
      const createdFile = await tx.uploadedFile.create({
        data: {
          filename: options.filename,
          mimeType: options.mimeType ?? "application/pdf",
          size: options.fileBytes.byteLength,
          bytes: Buffer.from(options.fileBytes),
          kind: "PROJECT_REPORT",
          uploadedById: options.uploadedById,
        },
      });
      fileId = createdFile.id;
    }

    const report = await tx.projectReport.upsert({
      where: { groupId: options.groupId },
      create: {
        cycleId: options.cycleId,
        groupId: options.groupId,
        fileId,
        filename: options.filename,
        extractedChars: trimmedText.length,
        rawText: trimmedText,
        uploadedById: options.uploadedById,
      },
      update: {
        ...(fileId ? { fileId } : {}),
        filename: options.filename,
        extractedChars: trimmedText.length,
        rawText: trimmedText,
        uploadedById: options.uploadedById,
      },
    });

    // Clean up superseded PDF blob so Postgres storage doesn't grow unbounded.
    if (fileId && existing?.fileId && existing.fileId !== fileId) {
      await tx.uploadedFile.deleteMany({
        where: { id: existing.fileId },
      });
    }

    return {
      id: report.id,
      groupId: report.groupId,
      filename: report.filename,
      extractedChars: report.extractedChars,
      updatedAt: report.updatedAt.toISOString(),
    };
  });
}
