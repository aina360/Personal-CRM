import { describe, expect, it } from "vitest";
import {
  TEMPLATE_STARTERS,
  bodyVariables,
  emptyTemplateDraft,
  previewTemplateBody,
  templateDraftProblems,
  toTemplateName,
  toVartifyTemplatePayload,
  type TemplateDraft,
} from "./whatsapp-templates-core";

function draft(patch: Partial<TemplateDraft>): TemplateDraft {
  return { ...emptyTemplateDraft(), name: "aina_test", body: "Hello there", ...patch };
}

describe("toTemplateName", () => {
  it("makes a Meta-safe name", () => {
    expect(toTemplateName("Welcome – Website leads!")).toBe("welcome_website_leads");
    expect(toTemplateName("  __Aina  Follow-up 2__ ")).toBe("aina_follow_up_2");
  });
});

describe("bodyVariables", () => {
  it("lists each blank once, in order", () => {
    expect(bodyVariables("Hi {{2}}, {{1}} and {{ 1 }} again")).toEqual([1, 2]);
    expect(bodyVariables("No blanks")).toEqual([]);
  });
});

describe("templateDraftProblems", () => {
  it("accepts every blueprint starter template", () => {
    for (const s of TEMPLATE_STARTERS) expect(templateDraftProblems(s.draft), s.draft.name).toEqual([]);
  });

  it("rejects bad names", () => {
    expect(templateDraftProblems(draft({ name: "Aina Welcome" }))).toContain("The name can only use lowercase letters, numbers and _.");
    expect(templateDraftProblems(draft({ name: "" }))).toContain("Give the template a name.");
  });

  it("wants blanks numbered without gaps and with samples", () => {
    expect(templateDraftProblems(draft({ body: "Hi {{1}}, about {{3}} today", bodyExamples: ["A", "B"] }))).toContain(
      "Number the blanks in order with no gaps: {{1}}, {{2}}, {{3}}…"
    );
    expect(templateDraftProblems(draft({ body: "Hi {{1}}, thanks.", bodyExamples: [""] }))).toContain(
      "Give a sample value for every blank, so Meta can review it."
    );
  });

  it("rejects a message that starts or ends with a blank", () => {
    const msg = "Meta rejects a message that starts or ends with a blank. Add a few words before or after it.";
    expect(templateDraftProblems(draft({ body: "{{1}}, welcome", bodyExamples: ["A"] }))).toContain(msg);
    expect(templateDraftProblems(draft({ body: "Welcome {{1}}.", bodyExamples: ["A"] }))).toContain(msg);
    expect(templateDraftProblems(draft({ body: "Welcome {{1}}, thanks", bodyExamples: ["A"] }))).not.toContain(msg);
  });

  it("checks buttons", () => {
    const problems = templateDraftProblems(draft({ buttons: [{ type: "URL", text: "Open", url: "http://x.com" }, { type: "QUICK_REPLY", text: "" }] }));
    expect(problems).toContain("Button 1 needs a web address starting with https://.");
    expect(problems).toContain("Button 2 needs a label.");
  });
});

describe("previewTemplateBody", () => {
  it("fills samples and leaves missing ones visible", () => {
    expect(previewTemplateBody("Hi {{1}}, about {{2}}", ["Ananya"])).toBe("Hi Ananya, about {{2}}");
  });
});

describe("toVartifyTemplatePayload", () => {
  it("builds Vartify's request body and drops empty parts", () => {
    expect(
      toVartifyTemplatePayload(
        draft({ body: " Hi {{1}}, thanks ", bodyExamples: ["Ananya", "extra"], buttons: [{ type: "QUICK_REPLY", text: " Yes ", url: "x" }] })
      )
    ).toEqual({
      name: "aina_test",
      language: "en",
      category: "UTILITY",
      body: "Hi {{1}}, thanks",
      body_examples: ["Ananya"],
      buttons: [{ type: "QUICK_REPLY", text: "Yes" }],
    });
  });
});
