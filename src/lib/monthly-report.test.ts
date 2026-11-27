import { describe, expect, it } from "vitest";
import { entryBodySchema, monthBounds, plannedSlots } from "./monthly-report";

// December 2026: the 1st is a Tuesday. Mondays are 7, 14, 21, 28.
const pattern = { "1": ["CAROUSEL" as const], "5": ["REEL" as const] };

describe("plannedSlots", () => {
  it("creates a slot for every matching weekday in the month", () => {
    const slots = plannedSlots({ year: 2026, month: 12, pattern, startDate: null, existing: new Set() });
    expect(slots.filter((s) => s.type === "CAROUSEL").map((s) => s.date)).toEqual(["2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"]);
    expect(slots.filter((s) => s.type === "REEL")).toHaveLength(4);
  });

  it("starts from the client's start date", () => {
    const slots = plannedSlots({ year: 2026, month: 12, pattern, startDate: "2026-12-10", existing: new Set() });
    expect(slots[0].date).toBe("2026-12-11");
  });

  it("never duplicates content that already exists", () => {
    const first = plannedSlots({ year: 2026, month: 12, pattern, startDate: null, existing: new Set() });
    const existing = new Set(first.map((s) => `${s.date}|${s.type}`));
    expect(plannedSlots({ year: 2026, month: 12, pattern, startDate: null, existing })).toEqual([]);
  });
});

describe("monthBounds", () => {
  it("handles February in a leap year", () => expect(monthBounds(2028, 2).to).toBe("2028-02-29"));
});

describe("entryBodySchema", () => {
  const base = { clientId: "c1", date: "2026-12-01", title: "Wish", posts: [{ platform: "INSTAGRAM", type: "STORY", status: "POSTED" }] };

  it("accepts a minimal entry and defaults the numbers to 0", () => {
    const parsed = entryBodySchema.parse(base);
    expect(parsed.posts[0]).toMatchObject({ views: 0, leads: 0, postLink: null });
  });

  it("rejects impossible dates, script links and an entry with no platform", () => {
    expect(entryBodySchema.safeParse({ ...base, date: "2026-02-30" }).success).toBe(false);
    expect(entryBodySchema.safeParse({ ...base, posts: [{ ...base.posts[0], postLink: "javascript:alert(1)" }] }).success).toBe(false);
    expect(entryBodySchema.safeParse({ ...base, posts: [] }).success).toBe(false);
  });
});
