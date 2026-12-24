import { describe, expect, it } from "vitest";
import { DEFAULT_POLICY, type AttendancePolicy } from "./attendance";
import { latestStart, memberMonth, monthDays, type MonthRecord } from "./attendance-month";

const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00.000+05:30`);
const day = (date: string, from: string, to: string | null, extra: Partial<MonthRecord> = {}): [string, MonthRecord] => {
  const checkIn = at(date, from);
  const checkOut = to ? at(date, to) : null;
  return [
    date,
    { checkIn, checkOut, workedMinutes: checkOut && (checkOut.getTime() - checkIn.getTime()) / 60_000, status: checkOut ? "PRESENT" : null, approvalStatus: checkOut ? "APPROVED" : "PENDING", ...extra },
  ];
};
const withShift: AttendancePolicy = {
  ...DEFAULT_POLICY,
  shifts: [{ name: "Day", type: "FULL_DAY", checkInStart: "09:00", checkInEnd: "10:15", checkOutStart: "18:00", checkOutEnd: "20:00" }],
};
// December 2026: the 1st is a Tuesday; Sundays are 6, 13, 20 and 27.
const run = (over: Partial<Parameters<typeof memberMonth>[0]> = {}) =>
  memberMonth({ month: "2026-12", today: "2026-12-08", joined: null, policy: DEFAULT_POLICY, holidays: new Map(), records: new Map(), leaves: new Map(), ...over });
const kinds = (r: ReturnType<typeof memberMonth>, n: number) => r.days.slice(0, n).map((d) => d.kind);

describe("monthDays", () => {
  it("knows how long each month is", () => {
    expect(monthDays("2026-12")).toHaveLength(31);
    expect(monthDays("2028-02").at(-1)).toBe("2028-02-29");
  });
});

describe("memberMonth", () => {
  it("says what each day was", () => {
    const r = run({
      records: new Map([
        day("2026-12-01", "09:30", "18:30"),
        day("2026-12-02", "09:30", "14:00", { status: "HALF_DAY" }),
        day("2026-12-03", "09:30", null),
        day("2026-12-08", "09:30", null),
      ]),
      leaves: new Map([["2026-12-04", { type: "FULL_DAY", reason: "Family function" }]]),
      holidays: new Map([["2026-12-07", "Founders' day"]]),
    });
    expect(kinds(r, 9)).toEqual(["PRESENT", "HALF_DAY", "REVIEW", "LEAVE", "ABSENT", "OFF", "HOLIDAY", "TODAY", "NONE"]);
    expect(r.totals).toMatchObject({ workingDays: 5, present: 1, halfDay: 1, leave: 1, absent: 1, review: 1, percent: 30 });
    expect(r.days[3].note).toBe("On leave: Family function");
  });
  it("adds up hours over complete days only", () => {
    const r = run({ records: new Map([day("2026-12-01", "09:30", "18:30"), day("2026-12-02", "10:00", "18:00"), day("2026-12-03", "09:30", null)]) });
    expect([r.totals.workedMinutes, r.totals.averageMinutes]).toEqual([1020, 510]);
  });
  it("waits for approval before counting a day", () => {
    const r = run({ records: new Map([day("2026-12-01", "09:30", "14:00", { status: "HALF_DAY", approvalStatus: "PENDING" }), day("2026-12-02", "09:30", "18:30", { approvalStatus: "REJECTED" })]) });
    expect(kinds(r, 2)).toEqual(["REVIEW", "ABSENT"]);
    expect(r.days[0].note).toBe("Half day, waiting for approval");
  });
  it("doesn't call today an absence before it's over", () => {
    expect(run().days[7]).toMatchObject({ kind: "TODAY", note: "Not in yet" });
    expect(run().totals.workingDays).toBe(6);
  });
  it("leaves out days before joining and days to come", () => {
    const r = run({ joined: "2026-12-04" });
    expect(kinds(r, 5)).toEqual(["NONE", "NONE", "NONE", "ABSENT", "ABSENT"]);
    expect(run({ today: "2026-11-30" }).totals).toMatchObject({ workingDays: 0, percent: null, averageMinutes: null });
  });
  it("doesn't count leave booked for later as a working day yet", () => {
    const r = run({ leaves: new Map([["2026-12-21", { type: "FULL_DAY", reason: null }]]) });
    expect(r.totals).toMatchObject({ leave: 1, workingDays: 6 });
  });
  it("marks late starts only when a full-day shift is set up, and never on half-day leave", () => {
    const records = new Map([day("2026-12-01", "10:15", "18:30"), day("2026-12-02", "10:16", "18:30"), day("2026-12-03", "14:00", "18:30", { status: "HALF_DAY" })]);
    const leaves = new Map([["2026-12-03", { type: "HALF_DAY" as const, reason: null }]]);
    expect(run({ records, leaves }).totals.late).toBe(0);
    expect(run({ records, leaves, policy: withShift }).days.slice(0, 3).map((d) => d.late)).toEqual([false, true, false]);
    expect([latestStart(DEFAULT_POLICY), latestStart(withShift)]).toEqual([null, 615]);
  });
  it("shows someone who came in on a day off without counting it", () => {
    const r = run({ records: new Map([day("2026-12-06", "11:00", "15:00")]) });
    expect(r.days[5]).toMatchObject({ kind: "OFF", note: "Came in on a day off" });
    expect(r.totals.present).toBe(0);
  });
});
