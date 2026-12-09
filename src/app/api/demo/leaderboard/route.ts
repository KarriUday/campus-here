import { NextResponse } from "next/server";
import { getMockLeaderboardPayload } from "@/server/mock/leaderboard-mock";

export async function GET() {
  if (process.env.MOCK_LEADERBOARD !== "true") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  return NextResponse.json({
    ...getMockLeaderboardPayload(),
    hasServerApiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
  });
}
