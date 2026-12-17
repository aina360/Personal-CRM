import { describe, expect, it } from "vitest";
import {
  STAGE_MESSAGE_DEFAULTS,
  fillStageEmail,
  parseStageVars,
  stageMessageDueAt,
  stageMessageNotice,
  stageTemplateVars,
  type StageLead,
} from "./stage-messages-core";

const lead: StageLead = {
  name: "Ananya Shah",
  company: "Shah Traders",
  product: "Website",
  email: "ananya@example.com",
  meetingDate: new Date("2026-12-20T05:30:00Z"), // 11:00 am IST
  assigneeName: "Ravi Patel",
  assigneePhone: "+91 98765 43210",
};

/** A UTC instant for this IST wall-clock time. */
function ist(y: number, m: number, d: number, h: number, min = 0) {
  return new Date(Date.UTC(y, m - 1, d, h, min) - 5.5 * 3600_000);
}

describe("stageMessageDueAt", () => {
  it("waits two minutes during the day", () => {
    expect(stageMessageDueAt(ist(2026, 12, 18, 11, 0))).toEqual(ist(2026, 12, 18, 11, 2));
  });
  it("holds early-morning changes until 10 am the same day", () => {
    expect(stageMessageDueAt(ist(2026, 12, 18, 7, 30))).toEqual(ist(2026, 12, 18, 10));
  });
  it("holds evening changes until 10 am the next day", () => {
    expect(stageMessageDueAt(ist(2026, 12, 18, 18, 59))).toEqual(ist(2026, 12, 19, 10));
    expect(stageMessageDueAt(ist(2026, 12, 31, 23, 0))).toEqual(ist(2027, 1, 1, 10));
  });
});

describe("stageTemplateVars", () => {
  it("fills fields and fixed text", () => {
    expect(
      stageTemplateVars([{ field: "firstName" }, { field: "meetingDate" }, { field: "meetingTime" }, { text: " https://meet.example/x " }], lead)
    ).toEqual({ values: ["Ananya", "20 December", "11:00 am", "https://meet.example/x"] });
  });
  it("names the blank that came out empty", () => {
    expect(stageTemplateVars([{ field: "firstName" }, { field: "meetingDate" }], { ...lead, meetingDate: null })).toEqual({
      missing: "Meeting date",
    });
    expect(stageTemplateVars([{ text: "" }], lead)).toEqual({ missing: "Fixed text" });
  });
});

describe("fillStageEmail", () => {
  it("fills placeholders and keeps unknown ones", () => {
    expect(fillStageEmail("Hi {firstName}, your {product} at {meetingTime} {oops}", lead)).toBe("Hi Ananya, your Website at 11:00 am {oops}");
  });
  it("uses stand-ins and drops empty placeholder-only lines", () => {
    const text = "About {product}.\n\nWarm regards,\n{assignee}\n{assigneePhone}\nAina Tech";
    expect(fillStageEmail(text, { ...lead, product: null, assigneeName: null, assigneePhone: null })).toBe(
      "About our services.\n\nWarm regards,\nour team\nAina Tech"
    );
  });
});

describe("parseStageVars", () => {
  it("keeps valid entries only", () => {
    expect(parseStageVars([{ field: "name" }, { field: "bogus" }, { text: "x" }, null, "name"])).toEqual([{ field: "name" }, { text: "x" }]);
    expect(parseStageVars(null)).toEqual([]);
  });
});

describe("stageMessageNotice", () => {
  it("says minutes during the day and the time otherwise", () => {
    const now = ist(2026, 12, 18, 11);
    expect(stageMessageNotice(ist(2026, 12, 18, 11, 2).toISOString(), now)).toContain("in 2 minutes");
    expect(stageMessageNotice(ist(2026, 12, 19, 10).toISOString(), now)).toContain("10:00 am");
  });
});

describe("STAGE_MESSAGE_DEFAULTS", () => {
  it("suggests an email wherever it suggests a template", () => {
    for (const d of Object.values(STAGE_MESSAGE_DEFAULTS)) {
      if (d.template) expect(d.email.subject && d.email.body, d.label).toBeTruthy();
    }
  });
});
