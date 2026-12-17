import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";
import { processDueStageMessages } from "@/lib/stage-messages";

/**
 * Sends the stage-change messages that are due. Called every minute by the
 * sweep in server.js with the CRON_SECRET header; an Admin can also call it
 * to test. Safe to call any number of times: each message is claimed once.
 */
export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const viaCron = !!cronSecret && req.headers.get("x-cron-secret") === cronSecret;
  if (!viaCron) {
    const user = await getCurrentUser();
    if (!user || !isAdmin(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return NextResponse.json(await processDueStageMessages());
}
