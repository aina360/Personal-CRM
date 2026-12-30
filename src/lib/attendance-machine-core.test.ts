import { describe, expect, it } from "vitest";
import { DEFAULT_POLICY } from "./attendance";
import {
  isSettledByPerson,
  normalizeMachineId,
  parseMachineTime,
  planDay,
  punchDayBounds,
  punchDayKey,
  readDirectPunch,
  sameTimes,
  type DayTimes,
} from "./attendance-machine-core";

const t = (hhmm: string, day = "2026-12-18") => new Date(`${day}T${hhmm}:00.000+05:30`);
const none: DayTimes = { checkIn: null, checkOut: null, machineIn: null, machineOut: null, breakIn: null, breakMinutes: 0 };
const plan = (punches: Date[], record: DayTimes | null = null, inProgress = false, policy = DEFAULT_POLICY) =>
  planDay(punches, record, inProgress, policy);

describe("reading the machine's log", () => {
  it("reads its time as India time and refuses impossible ones", () => {
    expect(parseMachineTime("2026-12-19 09:25:00")).toEqual(new Date("2026-12-19T03:55:00.000Z"));
    expect(parseMachineTime("2026-02-31 09:25:00")).toBeNull();
    expect(parseMachineTime("2026-12-19 25:00:00")).toBeNull();
    expect(parseMachineTime("yesterday")).toBeNull();
  });
  it("ignores the zeros an ID is padded with", () => {
    expect(normalizeMachineId("000000000007")).toBe("7");
    expect(normalizeMachineId("000")).toBe("0");
    expect(normalizeMachineId(" 120 ")).toBe("120");
  });
  it("counts a punch after midnight for the day before", () => {
    expect(punchDayKey(t("01:30", "2026-12-19"))).toBe("2026-12-18");
    expect(punchDayKey(t("04:59", "2026-12-19"))).toBe("2026-12-18");
    expect(punchDayKey(t("05:00", "2026-12-19"))).toBe("2026-12-19");
    const { start, end } = punchDayBounds("2026-12-18");
    expect([punchDayKey(start), punchDayKey(new Date(end.getTime() - 1)), punchDayKey(end)]).toEqual(["2026-12-18", "2026-12-18", "2026-12-19"]);
  });
});

describe("planDay", () => {
  it("uses the first and last punch, whatever order they arrive in", () => {
    const p = plan([t("18:30"), t("13:00"), t("09:30"), t("13:45")])!;
    expect([p.checkIn, p.checkOut, p.workedMinutes, p.status]).toEqual([t("09:30"), t("18:30"), 540, "PRESENT"]);
    expect([p.machineIn, p.machineOut]).toEqual([t("09:30"), t("18:30")]);
  });
  it("keeps a late night in one day", () => {
    expect(plan([t("14:00"), t("00:40", "2026-12-19")])!.workedMinutes).toBe(640);
  });
  it("leaves the check-out empty when only one punch was made", () => {
    const p = plan([t("09:30"), t("09:31")])!;
    expect([p.checkIn, p.checkOut, p.status]).toEqual([t("09:30"), null, null]);
  });
  it("doesn't take lunch for the check-out while the day is in progress", () => {
    expect(plan([t("09:30"), t("13:00")], null, true)!.checkOut).toBeNull();
    expect(plan([t("09:30"), t("13:00")], null, false)!.checkOut).toEqual(t("13:00"));
    expect(plan([t("09:30"), t("17:30")], null, true)!.checkOut).toEqual(t("17:30"));
  });
  it("takes a punch in a full-day check-out window as leaving", () => {
    const policy = {
      ...DEFAULT_POLICY,
      shifts: [{ name: "Day", type: "FULL_DAY" as const, checkInStart: "09:00", checkInEnd: "11:00", checkOutStart: "18:00", checkOutEnd: "20:00" }],
    };
    expect(plan([t("11:00"), t("18:10")], null, true, policy)!.checkOut).toEqual(t("18:10"));
  });
  it("combines with times entered on the dashboard", () => {
    const own = { ...none, checkIn: t("09:20") };
    const p = plan([t("18:00")], own)!;
    expect([p.checkIn, p.machineIn, p.checkOut, p.machineOut]).toEqual([t("09:20"), null, t("18:00"), t("18:00")]);
    const worked = { ...none, checkIn: t("09:40"), checkOut: t("21:00") };
    const q = plan([t("09:30"), t("18:00")], worked)!;
    expect([q.checkIn, q.checkOut, q.machineOut]).toEqual([t("09:30"), t("21:00"), null]);
  });
  it("gives the same answer when run again", () => {
    const first = plan([t("09:30"), t("18:30")], { ...none, checkIn: t("09:40"), breakIn: t("13:00") })!;
    expect(first.breakMinutes).toBe(330);
    const again = plan([t("09:30"), t("18:30")], first)!;
    expect(again).toEqual(first);
    expect(sameTimes(first, again)).toBe(true);
  });
  it("takes its own times back when the punches are no longer this person's", () => {
    expect(plan([], plan([t("09:30"), t("18:30")]))).toBeNull();
    const p = plan([], { ...none, checkIn: t("09:20"), checkOut: t("18:00"), machineOut: t("18:00") })!;
    expect([p.checkIn, p.checkOut, p.status]).toEqual([t("09:20"), null, null]);
  });
});

describe("isSettledByPerson", () => {
  it("is true once anyone has approved, overridden or edited the day", () => {
    const auto = { approvedById: null, statusOverride: false, audits: 0 };
    expect(isSettledByPerson(auto)).toBe(false);
    expect(isSettledByPerson({ ...auto, approvedById: "u1" })).toBe(true);
    expect(isSettledByPerson({ ...auto, statusOverride: true })).toBe(true);
    expect(isSettledByPerson({ ...auto, audits: 1 })).toBe(true);
  });
});

describe("a punch the machine sends itself", () => {
  const punch = { user_id: "7", io_time: "20261230160920", log_image: null, verify_mode: 268435456 };

  it("is the same punch as the one iAS writes, which has no seconds", () => {
    expect(readDirectPunch(punch)).toEqual({ machineId: "7", at: parseMachineTime("2026-12-30 16:09:00") });
    expect(readDirectPunch({ ...punch, user_id: "000000000007" })).toEqual(readDirectPunch(punch));
  });

  it("is nothing when it names no person or no real time", () => {
    for (const bad of [{ user_id: "" }, { user_id: "0" }, { user_id: "abc" }, { user_id: undefined }, { io_time: "20261332000000" }, { io_time: null }]) {
      expect(readDirectPunch({ ...punch, ...bad })).toBeNull();
    }
    expect(readDirectPunch(null)).toBeNull();
  });
});
