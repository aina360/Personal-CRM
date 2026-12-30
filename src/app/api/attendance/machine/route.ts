import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";
import { dateFromKey, istDateKey, keyFromDate } from "@/lib/attendance";
import { addDays, punchDayKey } from "@/lib/attendance-machine-core";
import { assignMachineId, getMachine } from "@/lib/attendance-machine";
import { linkState } from "@/lib/attendance-machine-direct";

const RECENT_PER_ID = 6;

/** What Admin → Attendance → Machine shows. */
async function snapshot() {
  const today = punchDayKey(new Date());
  const [machine, ids, people, users, recent, missing] = await Promise.all([
    getMachine(),
    db.attendancePunch.groupBy({ by: ["machineId"], _count: { _all: true }, _max: { at: true } }),
    db.attendanceMachineUser.findMany(),
    // Someone blocked since they were matched still has to show as the match.
    db.user.findMany({ where: { OR: [{ isActive: true }, { attendanceMachineIds: { some: {} } }] }, select: { id: true, name: true, surname: true }, orderBy: { name: "asc" } }),
    db.attendancePunch.findMany({ orderBy: { at: "desc" }, take: 500 }),
    db.attendance.findMany({
      where: {
        machineIn: { not: null },
        checkOut: null,
        status: null,
        date: { gte: dateFromKey(addDays(today, -31)), lt: dateFromKey(today) },
      },
      select: { id: true, date: true, checkIn: true, user: { select: { name: true, surname: true } } },
      orderBy: { date: "desc" },
    }),
  ]);
  const userOf = new Map(people.map((p) => [p.machineId, p.userId]));
  return {
    hasKey: !!machine.tokenHash,
    startDate: keyFromDate(machine.startDate),
    lastSeenAt: machine.lastSeenAt,
    lastDownloadAt: machine.lastDownloadAt,
    direct: {
      code: machine.deviceCode,
      port: Number(process.env.ATTENDANCE_MACHINE_PORT ?? 8055),
      seenAt: machine.directSeenAt,
      refusedAt: linkState.refusedAt && new Date(linkState.refusedAt),
      clockAheadMinutes: linkState.clockAheadMs === null ? null : Math.round(linkState.clockAheadMs / 60_000),
    },
    users,
    ids: ids
      .map((i) => ({
        machineId: i.machineId,
        userId: userOf.get(i.machineId) ?? null,
        punches: i._count._all,
        lastAt: i._max.at,
        recent: recent
          .filter((r) => r.machineId === i.machineId)
          .slice(0, RECENT_PER_ID)
          .map((r) => r.at),
      }))
      .sort((a, b) => a.machineId.length - b.machineId.length || a.machineId.localeCompare(b.machineId)),
    missingPunch: missing.map((m) => ({ id: m.id, date: keyFromDate(m.date), checkIn: m.checkIn, user: m.user })),
  };
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.json(await snapshot());
}

const patchSchema = z.union([
  z.object({ machineId: z.string().regex(/^\d{1,32}$/), userId: z.string().min(1).nullable() }).strict(),
  z.object({ startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => !Number.isNaN(Date.parse(v)), "Not a date") }).strict(),
]);

/** Either says who a machine ID is, or changes the day punches count from. */
export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  const body = parsed.data;

  if ("startDate" in body) {
    if (body.startDate > istDateKey()) return NextResponse.json({ error: "The start date can't be in the future" }, { status: 400 });
    const machine = await getMachine();
    await db.attendanceMachine.update({
      where: { id: machine.id },
      // Earlier days still have to be settled once their punches arrive.
      data: { startDate: dateFromKey(body.startDate), ...(body.startDate < keyFromDate(machine.startDate) && { closedThrough: null }) },
    });
  } else {
    if (body.userId && !(await db.user.findUnique({ where: { id: body.userId }, select: { id: true } }))) {
      return NextResponse.json({ error: "That person no longer exists" }, { status: 400 });
    }
    await assignMachineId(body.machineId, body.userId);
  }
  return NextResponse.json(await snapshot());
}
