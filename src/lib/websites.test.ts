import { describe, expect, it } from "vitest";
import { customStatuses, daysUntil, isSoftwareDepartment, normalizeStatus, normalizeWebsiteUrl, renewalNote, websiteAccess, websiteBodySchema } from "@/lib/websites";

const who = (over: Partial<Parameters<typeof websiteAccess>[0]> = {}) => ({
  isAdmin: false,
  isDepartmentAdmin: false,
  inSoftwareDepartment: false,
  blocked: false,
  grant: null,
  ...over,
});
const none = { canRead: false, canCreate: false, canUpdate: false, canDelete: false };

describe("isSoftwareDepartment", () => {
  it("matches software and website departments by name or slug", () => {
    expect(isSoftwareDepartment({ name: "Software", slug: "software" })).toBe(true);
    expect(isSoftwareDepartment({ name: "Website Development", slug: "x" })).toBe(true);
    expect(isSoftwareDepartment({ name: "Tech", slug: "web-development" })).toBe(true);
    expect(isSoftwareDepartment({ name: "Social Media", slug: "social-media" })).toBe(false);
    expect(isSoftwareDepartment(null)).toBe(false);
  });
});

describe("normalizeWebsiteUrl", () => {
  it("adds https:// and keeps http(s) addresses", () => {
    expect(normalizeWebsiteUrl("example.com")).toBe("https://example.com/");
    expect(normalizeWebsiteUrl(" http://example.com/a?b=1 ")).toBe("http://example.com/a?b=1");
    expect(normalizeWebsiteUrl("www.example.in:8080/x")).toBe("https://www.example.in:8080/x");
  });
  it("refuses anything that is not a web address", () => {
    for (const bad of ["", "javascript:alert(1)", "data:text/html,hi", "ftp://example.com", "mailto:a@b.com", "not a url", "localhost"]) {
      expect(normalizeWebsiteUrl(bad)).toBeNull();
    }
  });
});

describe("websiteBodySchema", () => {
  const ok = { companyName: " Sunrise ", websiteUrl: "sunrise.in", status: "DEPLOYED", hostingRenewalDate: "2027-03-01" };
  it("cleans the input", () => {
    expect(websiteBodySchema.parse(ok)).toEqual({ companyName: "Sunrise", websiteUrl: "https://sunrise.in/", status: "DEPLOYED", hostingRenewalDate: "2027-03-01", notes: null });
  });
  it("allows no URL and no renewal date", () => {
    expect(websiteBodySchema.parse({ ...ok, websiteUrl: "", hostingRenewalDate: null })).toMatchObject({ websiteUrl: null, hostingRenewalDate: null });
  });
  it("rejects a missing name, a bad URL, status or date", () => {
    expect(websiteBodySchema.safeParse({ ...ok, companyName: "  " }).success).toBe(false);
    expect(websiteBodySchema.safeParse({ ...ok, websiteUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(websiteBodySchema.safeParse({ ...ok, status: "   " }).success).toBe(false);
    expect(websiteBodySchema.safeParse({ ...ok, status: "x".repeat(61) }).success).toBe(false);
    expect(websiteBodySchema.safeParse({ ...ok, hostingRenewalDate: "2027-02-30" }).success).toBe(false);
  });
});

describe("renewalNote", () => {
  it("counts days and flags what needs attention", () => {
    expect(daysUntil("2026-12-31", "2026-12-09")).toBe(22);
    expect(renewalNote(null, "2026-12-09")).toEqual({ text: "No date set", tone: "none" });
    expect(renewalNote("2026-12-08", "2026-12-09")).toEqual({ text: "Overdue by 1 day", tone: "overdue" });
    expect(renewalNote("2026-12-09", "2026-12-09")).toEqual({ text: "Renews today", tone: "soon" });
    expect(renewalNote("2027-01-08", "2026-12-09")).toEqual({ text: "In 30 days", tone: "soon" });
    expect(renewalNote("2027-01-09", "2026-12-09")).toEqual({ text: "In 31 days", tone: "ok" });
  });
});

describe("websiteAccess", () => {
  it("gives admins everything", () => {
    expect(websiteAccess(who({ isAdmin: true }))).toEqual({ canRead: true, canCreate: true, canUpdate: true, canDelete: true });
  });
  it("lets the Software department see, add and edit, but only its Admin delete", () => {
    expect(websiteAccess(who({ inSoftwareDepartment: true }))).toEqual({ canRead: true, canCreate: true, canUpdate: true, canDelete: false });
    expect(websiteAccess(who({ inSoftwareDepartment: true, isDepartmentAdmin: true })).canDelete).toBe(true);
  });
  it("gives other departments nothing, even their Admin", () => {
    expect(websiteAccess(who())).toEqual(none);
    expect(websiteAccess(who({ isDepartmentAdmin: true }))).toEqual(none);
  });
  it("follows a Permission Manager grant, and any ticked action opens the list", () => {
    const grant = { canCreate: false, canRead: false, canUpdate: true, canDelete: false };
    expect(websiteAccess(who({ grant }))).toEqual({ canRead: true, canCreate: false, canUpdate: true, canDelete: false });
    expect(websiteAccess(who({ grant: { ...grant, canDelete: true } })).canDelete).toBe(true);
  });
  it("lets a block override the department and a grant, but never an admin", () => {
    const grant = { canCreate: true, canRead: true, canUpdate: true, canDelete: true };
    expect(websiteAccess(who({ blocked: true, inSoftwareDepartment: true, grant }))).toEqual(none);
    expect(websiteAccess(who({ blocked: true, isAdmin: true })).canRead).toBe(true);
  });
});

describe("websiteBodySchema notes", () => {
  const base = { companyName: "A", status: "DEPLOYED" } as const;
  it("trims notes and treats an empty one as none", () => {
    expect(websiteBodySchema.parse({ ...base, notes: "  Domain with GoDaddy  " }).notes).toBe("Domain with GoDaddy");
    expect(websiteBodySchema.parse({ ...base, notes: "   " }).notes).toBeNull();
    expect(websiteBodySchema.parse(base).notes).toBeNull();
  });
  it("rejects very long notes", () => {
    expect(websiteBodySchema.safeParse({ ...base, notes: "x".repeat(3001) }).success).toBe(false);
  });
});

describe("custom statuses", () => {
  it("keeps the standard ones standard however they are typed", () => {
    expect(normalizeStatus("deployed")).toBe("DEPLOYED");
    expect(normalizeStatus(" Waiting  for approval ")).toBe("WAITING_FOR_APPROVAL");
    expect(normalizeStatus("CLIENT_SENDING_DOMAIN_DETAILS")).toBe("CLIENT_SENDING_DOMAIN_DETAILS");
  });
  it("keeps anything else as the typed text", () => {
    expect(normalizeStatus("  On   hold ")).toBe("On hold");
    expect(websiteBodySchema.parse({ companyName: "A", status: "Design in progress" }).status).toBe("Design in progress");
  });
  it("lists each custom status once, without the standard ones", () => {
    expect(customStatuses(["DEPLOYED", "On hold", "On hold", "Design", "WAITING_FOR_APPROVAL"])).toEqual(["Design", "On hold"]);
  });
});
