import { describe, expect, it } from "vitest";
import { DEFAULT_WELCOME_EMAIL, fillWelcomeEmail, welcomeEmailBodyHtml } from "@/lib/lead-welcome-core";
import { isLeadProduct, leadProductOptions } from "@/lib/lead-products";

describe("fillWelcomeEmail", () => {
  const lead = { name: "  Ananya Sharma ", company: "Sharma Wealth", product: "Website" };

  it("fills every placeholder", () => {
    expect(fillWelcomeEmail("{name}|{firstName}|{company}|{product}|{assignee}", lead, "Ravi Patel")).toBe(
      "Ananya Sharma|Ananya|Sharma Wealth|Website|Ravi Patel"
    );
  });

  it("uses neutral words for a missing product or assignee, blank for company", () => {
    const bare = { name: "Ananya", company: null, product: null };
    expect(fillWelcomeEmail("{product}/{assignee}/{company}.", bare, null)).toBe("our services/our team/.");
  });

  it("leaves unknown placeholders as typed", () => {
    expect(fillWelcomeEmail("Hi {firstname} {firstName}", lead, null)).toBe("Hi {firstname} Ananya");
  });

  it("reads well with the built-in wording", () => {
    const subject = fillWelcomeEmail(DEFAULT_WELCOME_EMAIL.subject, lead, "Ravi Patel");
    expect(subject).toBe("Thank you for contacting Aina Tech about Website");
    expect(fillWelcomeEmail(DEFAULT_WELCOME_EMAIL.body, lead, "Ravi Patel")).not.toMatch(/\{\w+\}/);
  });
});

describe("welcomeEmailBodyHtml", () => {
  it("escapes HTML and keeps paragraphs and line breaks", () => {
    const html = welcomeEmailBodyHtml("Hi <b>Ana</b> & co,\n\nLine one\nLine two\n\n\n");
    expect(html).toContain("Hi &lt;b&gt;Ana&lt;/b&gt; &amp; co,");
    expect(html).toContain("Line one<br>Line two");
    expect(html.match(/<p /g)).toHaveLength(2);
  });
});

describe("lead products", () => {
  it("knows the fixed list", () => {
    expect(isLeadProduct("WhatsApp API")).toBe(true);
    expect(isLeadProduct("whatsapp api")).toBe(false);
    expect(isLeadProduct(null)).toBe(false);
  });

  it("lists an old free-text value so the picker isn't blank", () => {
    expect(leadProductOptions().map((o) => o.value)).toHaveLength(5);
    expect(leadProductOptions("SEO").at(-1)).toEqual({ value: "SEO", label: "SEO (old value)" });
    expect(leadProductOptions("Website")).toHaveLength(5);
  });
});
