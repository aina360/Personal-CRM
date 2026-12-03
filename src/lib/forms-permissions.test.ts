import { describe, expect, it } from "vitest";
import { formInScopeWhere, formVisibleWhere, isFormInScope, isFormVisible, type FormAudience } from "./forms-permissions";
import type { PermissionUser } from "./permissions";

const software: PermissionUser = { id: "u1", role: "DEPARTMENT_USER", departmentId: "software" };
const noDepartment: PermissionUser = { ...software, departmentId: null };

function form(overrides: Partial<FormAudience> = {}): FormAudience {
  return { createdById: "someone", departmentId: "software", viewerDepartments: [], ...overrides };
}

describe("isFormInScope", () => {
  it("lets an all-department scope manage any form", () => {
    expect(isFormInScope(software, "all", form({ departmentId: "social" }))).toBe(true);
  });

  it("limits a department scope to that department", () => {
    expect(isFormInScope(software, "department", form())).toBe(true);
    expect(isFormInScope(software, "department", form({ departmentId: "social" }))).toBe(false);
    // Being the creator doesn't reach back into a form since moved elsewhere.
    expect(isFormInScope(software, "department", form({ departmentId: "social", createdById: "u1" }))).toBe(false);
  });

  it("leaves a form with no department to its creator", () => {
    expect(isFormInScope(software, "department", form({ departmentId: null }))).toBe(false);
    expect(isFormInScope(software, "department", form({ departmentId: null, createdById: "u1" }))).toBe(true);
    expect(isFormInScope(noDepartment, "department", form({ departmentId: null }))).toBe(false);
  });

  it("manages nothing without a scope", () => {
    expect(isFormInScope(software, null, form({ createdById: "u1" }))).toBe(false);
  });
});

describe("isFormVisible", () => {
  it("shows members their own department's forms", () => {
    expect(isFormVisible(software, null, form())).toBe(true);
  });

  it("hides other departments' forms unless shared", () => {
    const social = form({ departmentId: "social" });
    expect(isFormVisible(software, null, social)).toBe(false);
    expect(isFormVisible(software, "department", social)).toBe(false);
    expect(isFormVisible(software, null, { ...social, viewerDepartments: [{ departmentId: "software" }] })).toBe(true);
  });

  it("shows nothing to someone with no department and no scope", () => {
    expect(isFormVisible(noDepartment, null, form({ departmentId: null }))).toBe(false);
  });
});

describe("database filters", () => {
  it("don't filter an all-department scope", () => {
    expect(formInScopeWhere(software, "all")).toEqual({});
    expect(formVisibleWhere(software, "all")).toEqual({});
  });

  it("match nothing when there is nothing to match", () => {
    expect(formInScopeWhere(software, null)).toEqual({ id: { in: [] } });
    expect(formVisibleWhere(noDepartment, null)).toEqual({ OR: [] });
  });

  it("restrict a member to their own and shared forms", () => {
    expect(formVisibleWhere(software, null)).toEqual({
      OR: [{ departmentId: "software" }, { viewerDepartments: { some: { departmentId: "software" } } }],
    });
  });

  it("restrict a department scope to own department and own unassigned forms", () => {
    expect(formInScopeWhere(software, "department")).toEqual({
      OR: [{ departmentId: "software" }, { departmentId: null, createdById: "u1" }],
    });
    expect(formInScopeWhere(noDepartment, "department")).toEqual({ departmentId: null, createdById: "u1" });
  });
});
