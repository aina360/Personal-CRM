import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { keyFromDate } from "@/lib/attendance";
import { normalizeMachineId, parseMachineTime, punchDayKey } from "@/lib/attendance-machine-core";
import { closeFinishedDays, machineFromRequest, savePunches } from "@/lib/attendance-machine";

const bodySchema = z.object({
  /** When iAS last downloaded from the machine. */
  lastDownloadAt: z.string().datetime({ offset: true }).nullable().optional(),
  punches: z.array(z.object({ id: z.string().regex(/^\d{1,32}$/), at: z.string().max(19) })).max(1000),
});

/** For tools/attendance-sync on the office PC: the first day to send punches for. */
export async function GET(req: NextRequest) {
  const machine = await machineFromRequest(req);
  if (!machine) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ from: keyFromDate(machine.startDate) });
}

/**
 * Takes punches from tools/attendance-sync. It calls this every few minutes
 * even with nothing new, which shows the link is alive and settles days that
 * have ended. Sending the same punch twice does nothing.
 */
export async function POST(req: NextRequest) {
  const machine = await machineFromRequest(req);
  if (!machine) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });

  const from = keyFromDate(machine.startDate);
  // A machine whose clock is wrong can report times that haven't happened yet.
  const latest = Date.now() + 10 * 60_000;
  const punches = parsed.data.punches.flatMap((p) => {
    const at = parseMachineTime(p.at);
    return at && at.getTime() <= latest && punchDayKey(at) >= from ? [{ machineId: normalizeMachineId(p.id), at }] : [];
  });

  const added = await savePunches(punches);
  await closeFinishedDays(machine);
  await db.attendanceMachine.update({
    where: { id: machine.id },
    data: {
      lastSeenAt: new Date(),
      ...(parsed.data.lastDownloadAt && { lastDownloadAt: new Date(parsed.data.lastDownloadAt) }),
    },
  });

  return NextResponse.json({ added, skipped: parsed.data.punches.length - punches.length });
}
