import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleMachineMessage } from "@/lib/attendance-machine-direct";

const bodySchema = z.object({
  kind: z.string().max(40),
  deviceId: z.string().min(1).max(32),
  ip: z.string().min(1).max(45),
  data: z.unknown(),
});

/**
 * Internal only: machine-listener.js, in this same process, passes on what the
 * attendance machine sends. Gated by CRON_SECRET like the other internal routes.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("x-cron-secret") !== secret) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  return NextResponse.json({ code: await handleMachineMessage({ ...parsed.data, data: parsed.data.data ?? null }) });
}
