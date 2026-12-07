import { describe, expect, it } from "vitest";
import { billingSummary, parseSplit, partAmount, partLabels } from "./client-billing";

describe("parseSplit", () => {
  it("reads the parts however they are written", () => {
    for (const text of ["40, 30, 30", "40 30 30", "(40/30/30)", "40% + 30% + 30%", "40-30-30"]) {
      expect(parseSplit(text)).toEqual([40, 30, 30]);
    }
  });

  it("allows a plan that stops short of 100", () => {
    expect(parseSplit("40")).toEqual([40]);
  });

  it("refuses more than the whole, counting what is already planned", () => {
    expect(parseSplit("60, 50")).toContain("110%");
    expect(parseSplit("30", 80)).toContain("110%");
    expect(parseSplit("33.33, 33.33, 33.34")).toEqual([33.33, 33.33, 33.34]);
  });

  it("refuses text and zero", () => {
    expect(typeof parseSplit("half")).toBe("string");
    expect(typeof parseSplit("0, 100")).toBe("string");
    expect(typeof parseSplit("")).toBe("string");
  });
});

describe("partLabels", () => {
  it("names a first plan from advance to final", () => {
    expect(partLabels(3, 0)).toEqual(["Advance", "Part 2", "Final payment"]);
    expect(partLabels(1, 0)).toEqual(["Full payment"]);
  });

  it("numbers parts added later", () => {
    expect(partLabels(2, 2)).toEqual(["Part 3", "Part 4"]);
  });
});

describe("billingSummary", () => {
  const payments = [
    { percent: 40, invoiceSentOn: "2026-12-01", receivedOn: "2026-12-02" },
    { percent: 30, invoiceSentOn: "2026-12-05", receivedOn: null },
    { percent: 30, invoiceSentOn: null, receivedOn: null },
  ];

  it("works out what has come in and what is pending", () => {
    expect(billingSummary(50000, payments)).toEqual({
      plannedPercent: 100,
      receivedPercent: 40,
      receivedAmount: 20000,
      pendingAmount: 30000,
      invoicesSent: 2,
    });
  });

  it("still gives percentages without a project value", () => {
    expect(billingSummary(null, payments)).toMatchObject({ receivedPercent: 40, receivedAmount: null, pendingAmount: null });
    expect(partAmount(null, 40)).toBeNull();
  });
});
