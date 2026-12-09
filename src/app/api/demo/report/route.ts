import { NextResponse } from "next/server";
import { saveMockReport } from "@/server/mock/leaderboard-mock";
import { extractPdfText, MAX_PDF_BYTES } from "@/server/services/calendar";

export async function POST(request: Request) {
  if (process.env.MOCK_LEADERBOARD !== "true") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const form = await request.formData().catch(() => null);
  if (!form) {
    return NextResponse.json({ error: "Expected multipart form data." }, { status: 400 });
  }

  const groupId = String(form.get("groupId") ?? "").trim();
  if (!groupId) {
    return NextResponse.json({ error: "groupId is required." }, { status: 400 });
  }

  const file = form.get("file");
  const pasted = form.get("text");

  let filename = "pasted-report.txt";
  let rawText = "";

  try {
    if (file && typeof file !== "string") {
      if (file.size > MAX_PDF_BYTES) {
        return NextResponse.json(
          { error: `Report PDF exceeds ${MAX_PDF_BYTES / 1024 / 1024} MB.` },
          { status: 400 },
        );
      }
      const lower = file.name.toLowerCase();
      if (!lower.endsWith(".pdf") && !lower.endsWith(".txt")) {
        return NextResponse.json(
          { error: "Please upload a .pdf or .txt file." },
          { status: 400 },
        );
      }
      filename = file.name;
      const bytes = new Uint8Array(await file.arrayBuffer());
      rawText = lower.endsWith(".txt")
        ? new TextDecoder().decode(bytes)
        : await extractPdfText(bytes);
    }

    if (typeof pasted === "string" && pasted.trim()) {
      rawText = pasted.trim();
      if (!file || typeof file === "string") filename = "pasted-report.txt";
    }

    if (!rawText.trim()) {
      return NextResponse.json(
        { error: "Provide a readable PDF/TXT file or paste report text." },
        { status: 400 },
      );
    }

    const saved = saveMockReport({ groupId, filename, rawText });
    if (!saved) {
      return NextResponse.json({ error: "Group not found." }, { status: 404 });
    }

    return NextResponse.json({ report: saved });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not process report." },
      { status: 400 },
    );
  }
}
