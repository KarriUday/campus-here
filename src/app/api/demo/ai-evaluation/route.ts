import { NextResponse } from "next/server";
import { z } from "zod";
import { AiEvaluationError } from "@/server/services/ai-evaluation";
import { analyzeMockGroup } from "@/server/mock/leaderboard-mock";

const DemoAnalyzeSchema = z.object({
  groupId: z.string().min(1),
  apiKey: z.string().max(500).optional(),
  simulate: z.boolean().optional(),
});

export async function POST(request: Request) {
  if (process.env.MOCK_LEADERBOARD !== "true") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  const parsed = DemoAnalyzeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid payload." },
      { status: 400 },
    );
  }

  try {
    const evaluation = await analyzeMockGroup({
      groupId: parsed.data.groupId,
      apiKeyOverride: parsed.data.apiKey,
      simulate: parsed.data.simulate,
    });
    return NextResponse.json({ evaluation });
  } catch (error) {
    const status = error instanceof AiEvaluationError ? error.status : 400;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Evaluation failed." },
      { status },
    );
  }
}
