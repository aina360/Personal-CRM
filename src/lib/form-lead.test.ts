import { describe, expect, it } from "vitest";
import { autoLeadMatches, guessLeadDraft, leadNoteFromAnswers, phoneKey, type AutoLeadRule } from "./form-lead";

const answer = (type: string, label: string, value: string) => ({ type, label, value });

describe("guessLeadDraft", () => {
  it("doesn't take the company name for the person's name", () => {
    const draft = guessLeadDraft([
      answer("SHORT_TEXT", "Company Name", "Shah Financial"),
      answer("SHORT_TEXT", "Full Name", "Asha Shah"),
      answer("EMAIL", "Email", "asha@example.test"),
      answer("PHONE", "Mobile no", "9876543210"),
    ]);
    expect(draft).toEqual({ name: "Asha Shah", company: "Shah Financial", email: "asha@example.test", phone: "9876543210" });
  });

  it("falls back to the first short answer when no label says name", () => {
    expect(guessLeadDraft([answer("SHORT_TEXT", "Who are you?", "Ravi")]).name).toBe("Ravi");
  });

  it("ignores team lists and passwords", () => {
    const draft = guessLeadDraft([answer("PEOPLE", "Founder names", "1. Someone else"), answer("PASSWORD", "Name your password", "x")]);
    expect(draft.name).toBe("");
  });
});

describe("autoLeadMatches", () => {
  const platform: AutoLeadRule = { autoLead: true, autoLeadFieldId: "p", autoLeadOperator: "equals", autoLeadValue: "Website" };

  it("does nothing unless switched on", () => {
    expect(autoLeadMatches({ ...platform, autoLead: false }, ["p"], { p: "Website" })).toBe(false);
  });

  it("takes every response when there is no condition", () => {
    expect(autoLeadMatches({ ...platform, autoLeadFieldId: null }, [], {})).toBe(true);
  });

  it("takes only the chosen answer, whatever its case", () => {
    expect(autoLeadMatches(platform, ["p"], { p: "website" })).toBe(true);
    expect(autoLeadMatches(platform, ["p"], { p: "Social Media" })).toBe(false);
    expect(autoLeadMatches(platform, ["p"], {})).toBe(false);
  });

  it("can require just that a question was answered", () => {
    const filled = { ...platform, autoLeadOperator: "is_filled", autoLeadValue: null };
    expect(autoLeadMatches(filled, ["p"], { p: "New Website" })).toBe(true);
    expect(autoLeadMatches(filled, ["p"], { p: "" })).toBe(false);
  });

  it("matches nothing once the question it depends on is deleted", () => {
    expect(autoLeadMatches(platform, ["other"], { p: "Website" })).toBe(false);
  });
});

describe("phoneKey", () => {
  it("compares numbers without spaces or country code", () => {
    expect(phoneKey("+91 98765-43210")).toBe(phoneKey("9876543210"));
    expect(phoneKey("123")).toBeNull();
    expect(phoneKey(null)).toBeNull();
  });
});

describe("leadNoteFromAnswers", () => {
  it("lists the answers but never a password", () => {
    const note = leadNoteFromAnswers("Contact", [
      answer("CHECKBOX", "Services", "SEO|Website"),
      answer("PASSWORD", "Password", "secret-value"),
      answer("SHORT_TEXT", "City", ""),
    ]);
    expect(note).toBe('Added automatically from the form "Contact"\nServices: SEO, Website');
  });
});
