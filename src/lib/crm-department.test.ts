import { describe, expect, it } from "vitest";
import { pickCrmDepartmentIds } from "./crm-department";

const departments = [
  { id: "g", name: "General", slug: "general" },
  { id: "c", name: "CRM", slug: "crm" },
  { id: "w", name: "Website Development", slug: "website-development" },
  { id: "s", name: "Social Media Management", slug: "social-media-management" },
];

describe("pickCrmDepartmentIds", () => {
  it("finds the CRM department by name", () => {
    expect(pickCrmDepartmentIds(departments)).toEqual(["c"]);
  });
  it("matches a renamed department by slug, ignoring case", () => {
    expect(pickCrmDepartmentIds([{ id: "x", name: "Sales", slug: "Crm-team" }])).toEqual(["x"]);
  });
  it("returns nothing when there is no CRM department", () => {
    expect(pickCrmDepartmentIds(departments.filter((d) => d.id !== "c"))).toEqual([]);
  });
});
