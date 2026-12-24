import type { AttendanceApproval, AttendanceStatus } from "@/generated/prisma/enums";
import { hhmmToMinutes, isWorkingDay, istMinutesOfDay, type AttendancePolicy } from "@/lib/attendance";

/**
 * One member's month for Admin → Attendance → Monthly report: what each day
 * was, and the totals. Unlike summarize() in attendance.ts, which only counts
 * days that have a record, a working day with nothing at all is an absence
 * here: that is what a monthly report is read for.
 */

export type DayKind =
  | "PRESENT"
  | "HALF_DAY"
  | "ABSENT"
  | "LEAVE"
  /** Needs an Admin: no check-out, or waiting for approval. */
  | "REVIEW"
  /** Checked in today, not out yet, or today before any check-in. */
  | "TODAY"
  | "OFF"
  | "HOLIDAY"
  /** Before the person joined, or still to come. */
  | "NONE";

export interface MonthRecord {
  checkIn: Date | null;
  checkOut: Date | null;
  workedMinutes: number | null;
  status: AttendanceStatus | null;
  approvalStatus: AttendanceApproval;
}

export interface MonthDay {
  date: string;
  kind: DayKind;
  checkIn: Date | null;
  checkOut: Date | null;
  workedMinutes: number | null;
  late: boolean;
  note: string | null;
}

export interface MonthTotals {
  /** Working days so far, up to yesterday, and today once it is settled. */
  workingDays: number;
  present: number;
  halfDay: number;
  leave: number;
  absent: number;
  review: number;
  late: number;
  workedMinutes: number;
  /** Over the days that have both a check-in and a check-out. */
  averageMinutes: number | null;
  /** (present + half days × 0.5) out of the working days so far; null when there are none yet. */
  percent: number | null;
}

/** Every date of "YYYY-MM". */
export function monthDays(month: string): string[] {
  const [y, m] = month.split("-").map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}

/** The last minute a full day can start without being late, or null when no full-day shift is set up. */
export function latestStart(policy: AttendancePolicy): number | null {
  const ends = policy.shifts
    .filter((s) => s.type === "FULL_DAY")
    .map((s) => hhmmToMinutes(s.checkInEnd))
    .filter((n) => !Number.isNaN(n));
  return ends.length > 0 ? Math.max(...ends) : null;
}

const STATUS_TEXT: Record<AttendanceStatus, string> = { PRESENT: "Present", HALF_DAY: "Half day", ABSENT: "Absent" };

export function memberMonth(opts: {
  month: string;
  today: string;
  /** Days before this aren't the member's, unless they have a record. */
  joined: string | null;
  policy: AttendancePolicy;
  holidays: Map<string, string>;
  records: Map<string, MonthRecord>;
  leaves: Map<string, { type: "FULL_DAY" | "HALF_DAY"; reason: string | null }>;
}): { days: MonthDay[]; totals: MonthTotals } {
  const { today, joined, policy, holidays, records, leaves } = opts;
  const holidayKeys = new Set(holidays.keys());
  const start = latestStart(policy);

  const days = monthDays(opts.month).map((date): MonthDay => {
    const record = records.get(date) ?? null;
    const leave = leaves.get(date) ?? null;
    const base = {
      date,
      checkIn: record?.checkIn ?? null,
      checkOut: record?.checkOut ?? null,
      workedMinutes: record?.workedMinutes ?? null,
      late: false,
    };
    const leaveNote = leave ? `${leave.type === "HALF_DAY" ? "Half-day leave" : "On leave"}${leave.reason ? `: ${leave.reason}` : ""}` : null;

    if (!isWorkingDay(date, policy, holidayKeys)) {
      const holiday = holidays.get(date);
      return { ...base, kind: holiday ? "HOLIDAY" : "OFF", note: [holiday, record?.checkIn && "Came in on a day off"].filter(Boolean).join(". ") || null };
    }
    if (leave?.type === "FULL_DAY") return { ...base, kind: "LEAVE", note: leaveNote };
    if (!record && (date > today || (joined !== null && date < joined))) return { ...base, kind: "NONE", note: null };

    const late = start !== null && leave === null && !!record?.checkIn && istMinutesOfDay(record.checkIn) > start;
    const worked = { ...base, late };
    if (!record || record.approvalStatus === "REJECTED") {
      if (!record && date === today) return { ...base, kind: "TODAY", note: "Not in yet" };
      return { ...base, kind: "ABSENT", note: record ? "Attendance was rejected" : "No check-in" };
    }
    if (record.status === null) {
      if (date >= today) return { ...worked, kind: "TODAY", note: "Working now" };
      return { ...worked, kind: "REVIEW", note: record.checkIn ? "No check-out" : "No times" };
    }
    if (record.approvalStatus === "PENDING") return { ...worked, kind: "REVIEW", note: `${STATUS_TEXT[record.status]}, waiting for approval` };
    return { ...worked, kind: record.status, note: leaveNote };
  });

  const count = (kind: DayKind) => days.filter((d) => d.kind === kind).length;
  const [present, halfDay, leave, absent, review] = (["PRESENT", "HALF_DAY", "LEAVE", "ABSENT", "REVIEW"] as const).map(count);
  // Leave booked for later this month is shown on its day but isn't a working day yet.
  const leaveSoFar = days.filter((d) => d.kind === "LEAVE" && d.date <= today).length;
  const workingDays = present + halfDay + leaveSoFar + absent + review;
  const full = days.filter((d) => d.workedMinutes !== null && d.checkOut);
  const workedMinutes = full.reduce((sum, d) => sum + d.workedMinutes!, 0);
  return {
    days,
    totals: {
      workingDays,
      present,
      halfDay,
      leave,
      absent,
      review,
      late: days.filter((d) => d.late).length,
      workedMinutes,
      averageMinutes: full.length > 0 ? Math.round(workedMinutes / full.length) : null,
      percent: workingDays > 0 ? Math.round(((present + halfDay * 0.5) / workingDays) * 1000) / 10 : null,
    },
  };
}
