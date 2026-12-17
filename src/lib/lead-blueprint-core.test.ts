import { describe, expect, it } from "vitest";
import {
  BLUEPRINT_KEYS,
  blueprintKeyFor,
  blueprintStages,
  canMake,
  journeyProblems,
  parseTransitions,
  suggestedTransitions,
  transitionMissing,
  type BlueprintLeadValues,
  type MoverContext,
} from "./lead-blueprint-core";

const values: BlueprintLeadValues = {
  product: "Website",
  email: "a@example.com",
  phone: "98765",
  company: null,
  meetingDate: null,
  assignedToId: "u1",
  lostReason: null,
};

describe("suggested journeys", () => {
  it("are valid for every key and only use that key's stages", () => {
    for (const key of BLUEPRINT_KEYS) {
      const transitions = suggestedTransitions(key);
      expect(journeyProblems(key, transitions), key).toEqual([]);
      expect(parseTransitions(transitions, key)).toEqual(transitions);
    }
  });
  it("use Social Media's own pipeline for its product", () => {
    expect(blueprintStages("Social Media Marketing").map((s) => s.label)).toEqual(["Lead Inquiry", "Calling", "Meeting", "Plan Discussion", "Approval"]);
    expect(suggestedTransitions("Social Media Marketing").some((t) => t.to === "LOST")).toBe(false);
  });
  it("carry the product's own checks", () => {
    const won = suggestedTransitions("Website").find((t) => t.id === "won")!;
    expect(won.checklist).toContain("50% advance received (SOP message M10)");
    expect(won.who).toBe("DEPT_ADMIN");
  });
});

describe("blueprintKeyFor", () => {
  it("falls back to the default journey", () => {
    expect(blueprintKeyFor("Zoho CRM")).toBe("Zoho CRM");
    expect(blueprintKeyFor("old free text")).toBe("default");
    expect(blueprintKeyFor(null)).toBe("default");
  });
});

describe("journeyProblems", () => {
  it("flags duplicates, blank names and unreachable stages", () => {
    const [a] = suggestedTransitions("default");
    const problems = journeyProblems("default", [a, { ...a, id: "x", name: " " }]);
    expect(problems.some((p) => p.includes("two moves"))).toBe(true);
    expect(problems.some((p) => p.startsWith("Name the move"))).toBe(true);
    expect(problems.some((p) => p.includes("Nothing leads to Won"))).toBe(true);
  });
});

describe("parseTransitions", () => {
  it("drops moves on stages outside the journey and unknown fields", () => {
    const raw = [
      { id: "a", name: "Go", from: "NEW", to: "PROPOSAL_SENT", fields: ["email", "bogus"] },
      { id: "b", name: "Bad", from: "NEW", to: "NEW" },
    ];
    expect(parseTransitions(raw, "default")).toEqual([
      { id: "a", name: "Go", from: "NEW", to: "PROPOSAL_SENT", who: "ANYONE", fields: ["email"], noteRequired: false, notePrompt: "", checklist: [] },
    ]);
    expect(parseTransitions(raw, "Social Media Marketing")).toEqual([]);
  });
});

describe("transitionMissing", () => {
  const move = suggestedTransitions("default").find((t) => t.id === "qualified")!;
  it("lists empty fields and unticked checklist items", () => {
    expect(transitionMissing(move, values, { checked: [] })).toEqual(["Meeting date", ...move.checklist]);
  });
  it("is empty once everything is there", () => {
    expect(transitionMissing(move, { ...values, meetingDate: "2026-12-20T05:30:00Z" }, { checked: move.checklist })).toEqual([]);
  });
  it("asks for the note", () => {
    const lost = suggestedTransitions("default").find((t) => t.id === "new-lost")!;
    expect(transitionMissing(lost, { ...values, lostReason: "PRICE" }, { note: " " })).toEqual(["What happened?"]);
  });
});

describe("canMake", () => {
  const lead = { assignedToId: "owner", departmentId: "d1" };
  const base: MoverContext = { userId: "someone", isAdmin: false, isDepartmentAdmin: false, departmentId: "d1" };
  const move = (who: "ANYONE" | "OWNER" | "DEPT_ADMIN" | "ADMIN") => ({ ...suggestedTransitions("default")[0], who });
  it("follows who may make the move", () => {
    expect(canMake(move("ANYONE"), base, lead)).toBe(true);
    expect(canMake(move("OWNER"), base, lead)).toBe(false);
    expect(canMake(move("OWNER"), { ...base, userId: "owner" }, lead)).toBe(true);
    expect(canMake(move("DEPT_ADMIN"), { ...base, isDepartmentAdmin: true }, lead)).toBe(true);
    expect(canMake(move("DEPT_ADMIN"), { ...base, isDepartmentAdmin: true, departmentId: "d2" }, lead)).toBe(false);
    expect(canMake(move("ADMIN"), base, lead)).toBe(false);
    expect(canMake(move("ADMIN"), { ...base, isAdmin: true }, lead)).toBe(true);
  });
});
