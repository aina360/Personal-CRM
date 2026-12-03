import { describe, expect, it } from "vitest";
import {
  DEFAULT_MESSAGE_TEMPLATES,
  fillPlaceholders,
  mergeTemplates,
  unfilledPlaceholders,
  whatsappNumber,
  whatsappUrl,
} from "./message-templates";

describe("DEFAULT_MESSAGE_TEMPLATES", () => {
  it("has the SOP's M01 to M21, each greeting and signed", () => {
    expect(DEFAULT_MESSAGE_TEMPLATES.map((t) => t.code)).toEqual(
      Array.from({ length: 21 }, (_, i) => `M${String(i + 1).padStart(2, "0")}`)
    );
    for (const t of DEFAULT_MESSAGE_TEMPLATES) {
      expect(t.body.startsWith("Dear [Name],")).toBe(true);
      expect(t.body.endsWith("Aina Tech Services LLP")).toBe(true);
      expect(t.subject).not.toBe("");
    }
  });
});

describe("fillPlaceholders", () => {
  it("fills what it knows and leaves the rest visible", () => {
    const filled = fillPlaceholders("Dear [Name], [Firm name] owes [amount]. [Name]!", { Name: "Asha", "Firm name": "  " });
    expect(filled).toBe("Dear Asha, [Firm name] owes [amount]. Asha!");
    expect(unfilledPlaceholders(filled, "Re: [amount]")).toEqual(["[Firm name]", "[amount]"]);
  });

  it("doesn't treat a value containing $ as a replacement pattern", () => {
    expect(fillPlaceholders("[amount]", { amount: "$& 500" })).toBe("$& 500");
  });
});

describe("mergeTemplates", () => {
  it("lays a saved edit over its default only", () => {
    const merged = mergeTemplates([{ code: "M03", subject: "New subject", body: "New body" }]);
    expect(merged[2]).toMatchObject({ code: "M03", title: "Missed call", body: "New body", edited: true });
    expect(merged[0]).toMatchObject({ body: DEFAULT_MESSAGE_TEMPLATES[0].body, edited: false });
  });
});

describe("whatsappNumber", () => {
  it("adds India's code to a bare mobile number", () => {
    expect(whatsappNumber("98765 43210")).toBe("919876543210");
    expect(whatsappNumber("09876543210")).toBe("919876543210");
  });

  it("keeps a number that already has a country code", () => {
    expect(whatsappNumber("+91-98765-43210")).toBe("919876543210");
    expect(whatsappNumber("919876543210")).toBe("919876543210");
    expect(whatsappNumber("+971 50 123 4567")).toBe("971501234567");
    expect(whatsappNumber("00971501234567")).toBe("971501234567");
  });

  it("rejects anything that isn't one usable number", () => {
    for (const bad of [null, "", "12345", "9876543210 / 9876500000", "call Asha"]) {
      expect(whatsappNumber(bad)).toBeNull();
    }
  });
});

describe("whatsappUrl", () => {
  it("encodes the message, with or without a number", () => {
    expect(whatsappUrl("919876543210", "A & B\nC")).toBe("https://wa.me/919876543210?text=A%20%26%20B%0AC");
    expect(whatsappUrl(null, "Hi")).toBe("https://wa.me/?text=Hi");
  });
});
