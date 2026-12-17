import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  describeVartifyError,
  isAllowedVartifyAccount,
  templateVariableCount,
  toE164,
  verifyVartifySignature,
  welcomeTemplateVars,
} from "@/lib/vartify-core";

function sign(body: string, secret: string, t: number) {
  return `t=${t},v1=${crypto.createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;
}

describe("toE164", () => {
  it("adds +91 to a bare Indian mobile and keeps international numbers", () => {
    expect(toE164("98765 43210")).toBe("+919876543210");
    expect(toE164("098765-43210")).toBe("+919876543210");
    expect(toE164("+44 20 7946 0958")).toBe("+442079460958");
  });

  it("rejects what isn't a phone number", () => {
    expect(toE164(null)).toBeNull();
    expect(toE164("call me")).toBeNull();
    expect(toE164("12345")).toBeNull();
  });
});

describe("verifyVartifySignature", () => {
  const secret = "whsec_test";
  const body = '{"event":"message.received","message":{"id":1}}';
  const now = 1_797_500_473;

  it("accepts a correct, fresh signature", () => {
    expect(verifyVartifySignature(body, sign(body, secret, now), secret, now)).toBe(true);
  });

  it("rejects a wrong secret, a changed body, a stale timestamp or a missing header", () => {
    expect(verifyVartifySignature(body, sign(body, "other", now), secret, now)).toBe(false);
    expect(verifyVartifySignature(body + " ", sign(body, secret, now), secret, now)).toBe(false);
    expect(verifyVartifySignature(body, sign(body, secret, now - 301), secret, now)).toBe(false);
    expect(verifyVartifySignature(body, null, secret, now)).toBe(false);
    expect(verifyVartifySignature(body, "t=abc,v1=zz", secret, now)).toBe(false);
  });
});

describe("isAllowedVartifyAccount", () => {
  it("only allows the configured account when one is set", () => {
    expect(isAllowedVartifyAccount("Pritesh@AinaTech.in", "pritesh@ainatech.in")).toBe(true);
    expect(isAllowedVartifyAccount("someone@ainatech.in", "pritesh@ainatech.in")).toBe(false);
  });

  it("otherwise only allows Aina Tech accounts", () => {
    expect(isAllowedVartifyAccount("ops@ainatech.in")).toBe(true);
    expect(isAllowedVartifyAccount("client@gmail.com")).toBe(false);
    expect(isAllowedVartifyAccount("x@notainatech.in")).toBe(false);
    expect(isAllowedVartifyAccount(null)).toBe(false);
  });
});

describe("welcomeTemplateVars", () => {
  const lead = { name: "Ananya Sharma", company: "Sharma Wealth", product: null };

  it("fills the template's blanks from the lead, in order", () => {
    expect(welcomeTemplateVars(["firstName", "company", "assignee"], lead, "Priya")).toEqual(["Ananya", "Sharma Wealth", "Priya"]);
  });

  it("gives up when a blank would be empty", () => {
    expect(welcomeTemplateVars(["name", "product"], lead, null)).toBeNull();
    expect(welcomeTemplateVars(["assignee"], lead, null)).toBeNull();
  });
});

describe("templateVariableCount", () => {
  it("prefers Vartify's variable_count and falls back to the body", () => {
    expect(templateVariableCount({ body: "Hi {{1}}", variable_count: 3 })).toBe(3);
    expect(templateVariableCount({ body: "Hi {{1}}, order {{2}} ships {{ 3 }}" })).toBe(3);
    expect(templateVariableCount({ body: "No blanks" })).toBe(0);
  });
});

describe("describeVartifyError", () => {
  it("explains auth and scope failures, and lists validation errors", () => {
    expect(describeVartifyError(401, { error: "Unauthenticated." })).toMatch(/API token/);
    expect(describeVartifyError(403, {})).toMatch(/messages:write/);
    expect(describeVartifyError(422, { message: "Invalid", errors: { phone: ["is invalid"] } })).toBe("Invalid (phone: is invalid)");
    expect(describeVartifyError(422, { error: "Template variable {{1}} is empty." })).toBe("Template variable {{1}} is empty.");
  });
});
