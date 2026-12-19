import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { db } from "@/lib/db";
import { getAttendancePolicy, getHolidayKeys } from "@/lib/attendance-settings";
import { AUTO_HALF_DAY_REASON, dateFromKey, isWorkingDay, istDateKey, keyFromDate } from "@/lib/attendance";
import { addDays, isSettledByPerson, planDay, punchDayBounds, punchDayKey, sameTimes } from "@/lib/attendance-machine-core";

const ID = "default";
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** The link's settings. Until an Admin changes it, punches count from the 1st of the month it is set up. */
export async function getMachine() {
  return db.attendanceMachine.upsert({
    where: { id: ID },
    create: { id: ID, startDate: dateFromKey(`${istDateKey().slice(0, 7)}-01`) },
    update: {},
  });
}

/** Makes a new key for the sync program, replacing any earlier one. Only its hash is kept. */
export async function createMachineKey(): Promise<string> {
  await getMachine();
  const token = `att_${randomBytes(32).toString("hex")}`;
  await db.attendanceMachine.update({ where: { id: ID }, data: { tokenHash: hash(token) } });
  return token;
}

/** The link's settings when the request carries its key, else null. */
export async function machineFromRequest(req: Request) {
  const token = /^Bearer (\S+)$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) return null;
  const machine = await db.attendanceMachine.findUnique({ where: { id: ID } });
  if (!machine?.tokenHash) return null;
  return timingSafeEqual(Buffer.from(hash(token)), Buffer.from(machine.tokenHash)) ? machine : null;
}

/**
 * Works out these people's attendance again from their punches, for each day
 * in the range. Days a person has corrected, approved or put on leave are left
 * alone, and so are days off: the CRM doesn't accept a check-in on those either.
 */
export async function recomputeDays(userIds: string[], fromKey: string, toKey: string): Promise<void> {
  if (userIds.length === 0 || fromKey > toKey) return;
  const dates = { gte: dateFromKey(fromKey), lte: dateFromKey(toKey) };
  const [policy, holidays, ids, leaves, records] = await Promise.all([
    getAttendancePolicy(),
    getHolidayKeys(),
    db.attendanceMachineUser.findMany({ where: { userId: { in: userIds } } }),
    db.userLeave.findMany({ where: { userId: { in: userIds }, date: dates, type: "FULL_DAY" }, select: { userId: true, date: true } }),
    db.attendance.findMany({
      where: { userId: { in: userIds }, date: dates },
      include: { _count: { select: { audits: true } } },
    }),
  ]);
  const punches = await db.attendancePunch.findMany({
    where: {
      machineId: { in: ids.map((i) => i.machineId) },
      at: { gte: punchDayBounds(fromKey).start, lt: punchDayBounds(toKey).end },
    },
  });

  const userOf = new Map(ids.map((i) => [i.machineId, i.userId]));
  const onLeave = new Set(leaves.map((l) => `${l.userId}|${keyFromDate(l.date)}`));
  const recordOf = new Map(records.map((r) => [`${r.userId}|${keyFromDate(r.date)}`, r]));
  const punchesOf = new Map<string, Date[]>();
  for (const p of punches) {
    const day = `${userOf.get(p.machineId)}|${punchDayKey(p.at)}`;
    punchesOf.set(day, [...(punchesOf.get(day) ?? []), p.at]);
  }

  const now = new Date();
  const todayKey = punchDayKey(now);
  for (const day of new Set([...punchesOf.keys(), ...recordOf.keys()])) {
    const [userId, key] = day.split("|");
    const record = recordOf.get(day) ?? null;
    if (record && isSettledByPerson({ ...record, audits: record._count.audits })) continue;

    const counts = isWorkingDay(key, policy, holidays) && !onLeave.has(day);
    const dayPunches = counts ? (punchesOf.get(day) ?? []) : [];
    // Nothing from the machine now or before: the record is entirely the dashboard's.
    if (dayPunches.length === 0 && !record?.machineIn && !record?.machineOut) continue;

    const plan = planDay(dayPunches, record, key === todayKey, policy);
    // Only if nobody changed the record since it was read above.
    const unchanged = record && { id: record.id, updatedAt: record.updatedAt };
    if (!plan) {
      if (unchanged) await db.attendance.deleteMany({ where: unchanged });
      continue;
    }
    if (record && sameTimes(record, plan)) continue;

    // Same rule as checking out on the dashboard: a full Present day needs no sign-off.
    const { status, ...times } = plan;
    const approved = status !== null && (!policy.requireApproval || status === "PRESENT");
    const data = {
      ...times,
      calculatedStatus: status,
      status,
      halfDayReason: status === "HALF_DAY" ? AUTO_HALF_DAY_REASON : null,
      approvalStatus: approved ? ("APPROVED" as const) : ("PENDING" as const),
      approvedAt: approved ? now : null,
    };
    if (unchanged) await db.attendance.updateMany({ where: unchanged, data });
    // skipDuplicates: the person may have checked in on the dashboard a moment ago; the next sync combines the two.
    else await db.attendance.createMany({ data: [{ userId, date: dateFromKey(key), ...data }], skipDuplicates: true });
  }
}

/** Stores punches and updates the days they belong to. Returns how many were new. */
export async function savePunches(punches: { machineId: string; at: Date }[]): Promise<number> {
  if (punches.length === 0) return 0;
  const { count } = await db.attendancePunch.createMany({ data: punches, skipDuplicates: true });
  const people = await db.attendanceMachineUser.findMany({
    where: { machineId: { in: [...new Set(punches.map((p) => p.machineId))] } },
    select: { userId: true },
  });
  const days = punches.map((p) => punchDayKey(p.at)).sort();
  await recomputeDays([...new Set(people.map((p) => p.userId))], days[0], days[days.length - 1]);
  return count;
}

/** Once a day is over its last punch becomes the check-out, even one that looked like lunch at the time. */
export async function closeFinishedDays(machine: { startDate: Date; closedThrough: Date | null }): Promise<void> {
  const yesterday = addDays(punchDayKey(new Date()), -1);
  const from = machine.closedThrough ? addDays(keyFromDate(machine.closedThrough), 1) : keyFromDate(machine.startDate);
  if (from > yesterday) return;
  const people = await db.attendanceMachineUser.findMany({ select: { userId: true }, distinct: ["userId"] });
  await recomputeDays(people.map((p) => p.userId), from, yesterday);
  await db.attendanceMachine.update({ where: { id: ID }, data: { closedThrough: dateFromKey(yesterday) } });
}

/** Says who a machine ID is (or nobody), and redoes the attendance of everyone that affects. */
export async function assignMachineId(machineId: string, userId: string | null): Promise<void> {
  const before = await db.attendanceMachineUser.findUnique({ where: { machineId } });
  if ((before?.userId ?? null) === userId) return;
  if (userId) {
    await db.attendanceMachineUser.upsert({ where: { machineId }, create: { machineId, userId }, update: { userId } });
  } else {
    await db.attendanceMachineUser.deleteMany({ where: { machineId } });
  }
  const machine = await getMachine();
  const affected = [before?.userId, userId].filter((id): id is string => !!id);
  await recomputeDays(affected, keyFromDate(machine.startDate), punchDayKey(new Date()));
}
