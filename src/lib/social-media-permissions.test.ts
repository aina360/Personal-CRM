import { describe, expect, it } from "vitest";
import {
  hasSocialMediaAccess,
  isSocialMediaLead,
  socialClientListWhere,
  canAccessSocialClient,
  canDeleteSocialClient,
  isSocialClient,
  pickSocialDepartmentIds,
  type SocialMembership,
} from "./social-media-permissions";
import type { PermissionUser } from "./permissions";

function user(overrides: Partial<PermissionUser> = {}): PermissionUser {
  return { id: "u1", role: "DEPARTMENT_USER", departmentId: null, ...overrides };
}

describe("hasSocialMediaAccess", () => {
  it("company admins always have access, with or without a membership row", () => {
    expect(hasSocialMediaAccess(user({ role: "ADMIN" }), null)).toBe(true);
    expect(hasSocialMediaAccess(user({ role: "SUPER_ADMIN" }), null)).toBe(true);
  });

  it("a regular user needs a membership row", () => {
    expect(hasSocialMediaAccess(user(), null)).toBe(false);
    expect(hasSocialMediaAccess(user(), { isLead: false })).toBe(true);
  });
});

describe("isSocialMediaLead", () => {
  it("company admins count as lead even without a membership row", () => {
    expect(isSocialMediaLead(user({ role: "ADMIN" }), null)).toBe(true);
  });

  it("a member is only a lead if their row says so", () => {
    expect(isSocialMediaLead(user(), { isLead: false })).toBe(false);
    expect(isSocialMediaLead(user(), { isLead: true })).toBe(true);
  });

  it("no membership row and not an admin is never a lead", () => {
    expect(isSocialMediaLead(user(), null)).toBe(false);
  });
});

describe("socialClientListWhere", () => {
  it("imposes no visibility filter for an admin, besides excluding trashed clients", () => {
    expect(socialClientListWhere(user({ role: "ADMIN" }), null)).toEqual({ AND: [{}, { deletedAt: null }] });
  });

  it("limits a lead to Social Media clients and their own", () => {
    expect(socialClientListWhere(user({ id: "u1" }), { isLead: true, departmentIds: ["social"] })).toEqual({
      AND: [
        {
          OR: [
            { createdById: "u1" },
            { assignedToId: "u1" },
            { departmentId: null },
            { departmentId: { in: ["social"] } },
          ],
        },
        { deletedAt: null },
      ],
    });
  });

  it("scopes a regular member to clients they created or are assigned", () => {
    const u = user({ id: "u1" });
    expect(socialClientListWhere(u, { isLead: false })).toEqual({
      AND: [{ OR: [{ createdById: "u1" }, { assignedToId: "u1" }] }, { deletedAt: null }],
    });
  });

  it("imposes no visibility filter for a module grant scoped to \"all\"", () => {
    expect(socialClientListWhere(user(), { isLead: false }, "all")).toEqual({ AND: [{}, { deletedAt: null }] });
  });

  it("widens a non-lead's own-record visibility to their department for a department-scoped grant", () => {
    const u = user({ id: "u1" });
    expect(socialClientListWhere(u, { isLead: false }, { departmentId: "dept-1" })).toEqual({
      AND: [
        {
          OR: [{ createdById: "u1" }, { assignedToId: "u1" }, { departmentId: "dept-1" }],
        },
        { deletedAt: null },
      ],
    });
  });

  it("flips to trashed-only when asked for the Trash listing", () => {
    expect(socialClientListWhere(user({ role: "ADMIN" }), null, undefined, { trashed: true })).toEqual({
      AND: [{}, { deletedAt: { not: null } }],
    });
  });
});

describe("canAccessSocialClient", () => {
  const membership: SocialMembership = { isLead: false };

  const theirs = { createdById: "other", assignedToId: "another", departmentId: "website" };

  it("an admin can access any client", () => {
    expect(canAccessSocialClient(user({ role: "ADMIN" }), null, theirs)).toBe(true);
  });

  it("a lead can access Social Media clients but not another department's", () => {
    const lead = { isLead: true, departmentIds: ["social"] };
    expect(canAccessSocialClient(user(), lead, { ...theirs, departmentId: "social" })).toBe(true);
    expect(canAccessSocialClient(user(), lead, { ...theirs, departmentId: null })).toBe(true);
    expect(canAccessSocialClient(user(), lead, theirs)).toBe(false);
  });

  it("a regular member can access a client they created", () => {
    const u = user({ id: "u1" });
    expect(canAccessSocialClient(u, membership, { ...theirs, createdById: "u1" })).toBe(true);
  });

  it("a regular member can access a client they're assigned to", () => {
    const u = user({ id: "u1" });
    expect(canAccessSocialClient(u, membership, { ...theirs, assignedToId: "u1" })).toBe(true);
  });

  it("a regular member cannot access a client that's neither theirs nor assigned to them", () => {
    const u = user({ id: "u1" });
    expect(canAccessSocialClient(u, membership, theirs)).toBe(false);
  });
});

describe("canDeleteSocialClient", () => {
  const website = { createdById: "u1", departmentId: "website" };
  const social = { createdById: "u1", departmentId: "social" };
  const can = (u: PermissionUser, m: SocialMembership | null, c: typeof website, scope: "all" | { departmentId: string } | null) =>
    canDeleteSocialClient(u, m, c, scope, ["social"]);

  it("lets whoever added another department's client delete it", () => {
    expect(can(user({ id: "u1" }), null, website, null)).toBe(true);
    expect(can(user({ id: "u2" }), null, website, null)).toBe(false);
  });

  it("keeps Social Media clients to leads, even for whoever added them", () => {
    expect(can(user({ id: "u1" }), { isLead: false }, social, null)).toBe(false);
    expect(can(user({ id: "u2" }), { isLead: true }, social, null)).toBe(true);
    expect(can(user({ id: "u2" }), { isLead: true }, website, null)).toBe(false);
  });

  it("honours an admin or a Delete grant covering the client's department", () => {
    const u = user({ id: "u2" });
    expect(can(user({ role: "ADMIN" }), null, social, null)).toBe(true);
    expect(can(u, null, social, "all")).toBe(true);
    expect(can(u, null, website, { departmentId: "website" })).toBe(true);
    expect(can(u, null, social, { departmentId: "website" })).toBe(false);
  });
});

describe("pickSocialDepartmentIds", () => {
  const departments = [
    { id: "d1", name: "Website Development", slug: "website-development" },
    { id: "d2", name: "Social Media", slug: "social-media" },
  ];

  it("goes by the department's name first, whoever is on the team", () => {
    expect(pickSocialDepartmentIds(departments, [{ isLead: true, departmentId: "d1" }])).toEqual(["d2"]);
  });

  it("falls back to the team leads' departments, then the members'", () => {
    const unnamed = [departments[0]];
    const members = [
      { isLead: false, departmentId: "d3" },
      { isLead: true, departmentId: "d4" },
    ];
    expect(pickSocialDepartmentIds(unnamed, members)).toEqual(["d4"]);
    expect(pickSocialDepartmentIds(unnamed, [members[0]])).toEqual(["d3"]);
  });

  it("treats a client with no department as Social Media", () => {
    expect(isSocialClient({ departmentId: null }, ["d2"])).toBe(true);
    expect(isSocialClient({ departmentId: "d2" }, ["d2"])).toBe(true);
    expect(isSocialClient({ departmentId: "d1" }, ["d2"])).toBe(false);
  });
});
