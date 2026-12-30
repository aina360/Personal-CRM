import type { AttendanceStatus } from "@/generated/prisma/enums";
import {
  classifyStatus,
  computeWorkedMinutes,
  dateFromKey,
  elapsedMinutes,
  istDateKey,
  istMinutesOfDay,
  withinWindow,
  type AttendancePolicy,
} from "@/lib/attendance";

/**
 * Turning the office machine's punches into a day's check-in and check-out.
 * The machine only says "this ID, this time": most people punch four times a
 * day (in, out for lunch, back, out), some twice, some forget one.
 */

/** A punch before 5 AM belongs to the day before: people working late punch out after midnight. */
export const DAY_START_MINUTES = 5 * 60;

/** Punches closer together than this are one visit to the machine, not an in and an out. */
export const SAME_VISIT_MINUTES = 10;

/** The attendance day a punch counts for. */
export function punchDayKey(at: Date): string {
  return istDateKey(new Date(at.getTime() - DAY_START_MINUTES * 60_000));
}

/** The real instants a day's punches fall between: `[start, end)`. */
export function punchDayBounds(key: string): { start: Date; end: Date } {
  const start = new Date(`${key}T05:00:00.000+05:30`);
  return { start, end: new Date(start.getTime() + 24 * 60 * 60_000) };
}

export function addDays(key: string, days: number): string {
  return new Date(dateFromKey(key).getTime() + days * 24 * 60 * 60_000).toISOString().slice(0, 10);
}

/**
 * "2026-12-19 09:25:00", the machine's own India time, as an instant. Null
 * when it isn't a real date and time.
 */
export function parseMachineTime(raw: string): Date | null {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})$/.exec(raw.trim());
  if (!m) return null;
  const at = new Date(`${m[1]}T${m[2]}.000+05:30`);
  if (Number.isNaN(at.getTime())) return null;
  // Date rolls 31 February over to March; a real time reads back unchanged.
  return new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 19) === `${m[1]}T${m[2]}` ? at : null;
}

/** "20261230160920", as the machine writes a time when it sends punches itself. */
export function parseCompactTime(raw: unknown): Date | null {
  const m = typeof raw === "string" ? /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(raw) : null;
  return m && parseMachineTime(`${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}`);
}

/**
 * A punch the machine sent itself. iAS drops the seconds, so they are dropped
 * here too: a punch that arrives both ways is then the same one. Null when the
 * message isn't about a person, such as a refused face.
 */
export function readDirectPunch(data: unknown): { machineId: string; at: Date } | null {
  const { user_id, io_time } = (data ?? {}) as { user_id?: unknown; io_time?: unknown };
  const id = String(user_id ?? "").trim();
  const at = parseCompactTime(io_time);
  if (!at || !/^\d{1,32}$/.test(id) || /^0+$/.test(id)) return null;
  return { machineId: normalizeMachineId(id), at: new Date(Math.floor(at.getTime() / 60_000) * 60_000) };
}

/** "000000000007" and "7" are the same ID. */
export function normalizeMachineId(raw: string): string {
  return raw.trim().replace(/^0+(?=.)/, "");
}

export interface DayTimes {
  checkIn: Date | null;
  checkOut: Date | null;
  machineIn: Date | null;
  machineOut: Date | null;
  breakIn: Date | null;
  breakMinutes: number;
}

export interface DayPlan extends DayTimes {
  workedMinutes: number | null;
  status: AttendanceStatus | null;
}

const same = (a: Date | null, b: Date | null) => (a?.getTime() ?? null) === (b?.getTime() ?? null);

/** Whether a punch on a day still in progress is the person leaving, not going for lunch. */
export function looksLikeLeaving(checkIn: Date, at: Date, breakMinutes: number, policy: AttendancePolicy): boolean {
  if ((computeWorkedMinutes(checkIn, at, breakMinutes) ?? 0) >= policy.fullDayMinutes) return true;
  return policy.shifts.some(
    (s) => s.type === "FULL_DAY" && !!s.checkOutStart && !!s.checkOutEnd && withinWindow(istMinutesOfDay(at), s.checkOutStart, s.checkOutEnd)
  );
}

/**
 * The day's times from its punches plus whatever was entered on the dashboard:
 * the earliest is the check-in, the latest the check-out. While the day is in
 * progress a punch only counts as the check-out if it looks like leaving.
 * Null means the day has no times at all.
 */
export function planDay(punches: Date[], record: DayTimes | null, inProgress: boolean, policy: AttendancePolicy): DayPlan | null {
  const ownIn = record?.checkIn && !same(record.checkIn, record.machineIn) ? record.checkIn : null;
  const ownOut = record?.checkOut && !same(record.checkOut, record.machineOut) ? record.checkOut : null;
  const sorted = [...punches].sort((a, b) => a.getTime() - b.getTime());
  const first = sorted[0] ?? null;
  const last = sorted[sorted.length - 1] ?? null;

  const checkIn = ownIn && (!first || ownIn <= first) ? ownIn : first;
  if (!checkIn) return null;

  let breakMinutes = record?.breakMinutes ?? 0;
  const leaving =
    last && elapsedMinutes(checkIn, last) >= SAME_VISIT_MINUTES && (!inProgress || looksLikeLeaving(checkIn, last, breakMinutes, policy))
      ? last
      : null;
  const checkOut = ownOut && ownOut > checkIn && (!leaving || ownOut >= leaving) ? ownOut : leaving;

  // A break still open when the person left ends there, as it does when checking out on the dashboard.
  let breakIn = record?.breakIn ?? null;
  if (checkOut && breakIn) {
    breakMinutes += elapsedMinutes(breakIn, checkOut);
    breakIn = null;
  }

  const workedMinutes = computeWorkedMinutes(checkIn, checkOut, breakMinutes);
  return {
    checkIn,
    checkOut,
    machineIn: same(checkIn, ownIn) ? null : checkIn,
    machineOut: !checkOut || same(checkOut, ownOut) ? null : checkOut,
    breakIn,
    breakMinutes,
    workedMinutes,
    status: workedMinutes === null ? null : classifyStatus(workedMinutes, policy),
  };
}

export function sameTimes(record: DayTimes, plan: DayPlan): boolean {
  return (
    same(record.checkIn, plan.checkIn) &&
    same(record.checkOut, plan.checkOut) &&
    same(record.machineIn, plan.machineIn) &&
    same(record.machineOut, plan.machineOut)
  );
}

/** A day someone has corrected, approved, rejected or put on leave. The machine never changes it. */
export function isSettledByPerson(record: { approvedById: string | null; statusOverride: boolean; audits: number }): boolean {
  return record.approvedById !== null || record.statusOverride || record.audits > 0;
}
