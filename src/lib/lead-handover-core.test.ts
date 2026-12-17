import { describe, expect, it } from "vitest";
import { LEAD_PRODUCTS } from "./lead-products";
import {
  HANDOVER_PLANS,
  daysFrom,
  handoverClientName,
  handoverPlan,
  handoverProjectName,
  handoverTaskDescription,
} from "./lead-handover-core";

describe("handover plans", () => {
  it("cover every product with three milestones in date order", () => {
    for (const product of LEAD_PRODUCTS) {
      const plan = HANDOVER_PLANS[product];
      expect(plan.milestones, product).toHaveLength(3);
      expect(plan.milestones.map((m) => m.days)).toEqual([3, 14, 30]);
    }
  });
  it("map products to client categories", () => {
    expect(handoverPlan("Zoho CRM")?.category).toBe("CRM");
    expect(handoverPlan("Website")?.category).toBe("WEBSITE");
    expect(handoverPlan("WhatsApp API")?.category).toBe("WHATSAPP");
    expect(handoverPlan("Social Media Marketing")?.category).toBe("SMM");
    expect(handoverPlan("Some old free text")).toBeNull();
    expect(handoverPlan(null)).toBeNull();
  });
});

describe("names", () => {
  it("prefer the company and fall back to the person", () => {
    expect(handoverClientName({ name: "Ananya Shah", company: " Shah Traders " })).toBe("Shah Traders");
    expect(handoverClientName({ name: "Ananya Shah", company: "" })).toBe("Ananya Shah");
    expect(handoverProjectName({ name: "Ananya Shah", company: null }, "Website")).toBe("Ananya Shah — Website");
  });
});

describe("handoverTaskDescription", () => {
  it("names the product, client, salesperson and contact", () => {
    const text = handoverTaskDescription({ name: "Ananya", company: "Shah Traders", phone: "98765", email: null }, "Website", "Ravi");
    expect(text).toContain("Website for Shah Traders, won by Ravi.");
    expect(text).toContain("Contact: Ananya · 98765");
    expect(text).toContain("kickoff meeting within 3 working days");
  });
});

describe("daysFrom", () => {
  it("adds whole days", () => {
    expect(daysFrom(new Date("2026-12-18T10:00:00Z"), 3).toISOString()).toBe("2026-12-21T10:00:00.000Z");
  });
});
