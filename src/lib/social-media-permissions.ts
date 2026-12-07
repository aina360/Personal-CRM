import type { PermissionUser } from "@/lib/permissions";
import { isAdmin } from "@/lib/permissions";

/**
 * Pure scoping/permission logic for the Social Media module, kept apart from
 * social-media.ts deliberately — that file imports db.ts, which eagerly
 * builds a Prisma client from DATABASE_URL, so anything importing it can't
 * be unit tested without a live database configured. These have no such
 * dependency (same split as src/lib/credentials.ts vs src/lib/auth.ts).
 */

export interface SocialMembership {
  isLead: boolean;
  /** Departments whose clients are Social Media clients, see pickSocialDepartmentIds. */
  departmentIds?: string[];
}

/**
 * Which departments are "Social Media". Departments are admin-named, so this
 * takes the ones with "social" in their name, else the departments of the
 * Social Media team's leads, else those of its members.
 */
export function pickSocialDepartmentIds(
  departments: { id: string; name: string; slug: string }[],
  members: { isLead: boolean; departmentId: string | null }[]
): string[] {
  const named = departments.filter((d) => /social/i.test(d.name) || /social/i.test(d.slug)).map((d) => d.id);
  if (named.length > 0) return named;
  const idsOf = (list: typeof members) => [...new Set(list.flatMap((m) => (m.departmentId ? [m.departmentId] : [])))];
  const leads = idsOf(members.filter((m) => m.isLead));
  return leads.length > 0 ? leads : idsOf(members);
}

/** Only these clients get the Social Media tools. */
export function isSocialClient(client: { departmentId: string | null }, socialDepartmentIds: string[]): boolean {
  return !client.departmentId || socialDepartmentIds.includes(client.departmentId);
}

/** Prisma filter matching isSocialClient. */
export function socialClientsOnly(socialDepartmentIds: string[]) {
  return { OR: [{ departmentId: null }, { departmentId: { in: socialDepartmentIds } }] };
}

/** Can this user see the Social Media module at all? Company admins always can, without needing a membership row. */
export function hasSocialMediaAccess(user: PermissionUser, membership: SocialMembership | null): boolean {
  return isAdmin(user) || !!membership;
}

/** Sees and manages every client, not just their own — company admins and members flagged as lead. */
export function isSocialMediaLead(user: PermissionUser, membership: SocialMembership | null): boolean {
  return isAdmin(user) || !!membership?.isLead;
}

/**
 * A Social Media team member (regular or lead) who ISN'T also a company
 * Admin/Super Admin. Their nav and access are restricted to the curated
 * Social Media set of modules (Dashboard/Tasks/Leads/Clients/Meetings/
 * Messages/Content Calendar/My Attendance) — company admins always see
 * everything, even if they also happen to hold a membership row.
 */
export function isSocialMediaOnlyUser(user: PermissionUser, membership: SocialMembership | null): boolean {
  return !isAdmin(user) && !!membership;
}

/**
 * Admins see every client. Everyone sees what they created or are assigned. A
 * Social Media lead also sees every Social Media client. `scope` (a Clients
 * module grant, from moduleAccessScope) widens this to everything for "all",
 * or to one department's clients.
 */
export function socialClientListWhere(
  user: PermissionUser,
  membership: SocialMembership | null,
  scope?: "all" | { departmentId: string } | null,
  opts?: { trashed?: boolean }
) {
  let visibility: object;
  if (isAdmin(user) || scope === "all") {
    visibility = {};
  } else {
    const or: object[] = [{ createdById: user.id }, { assignedToId: user.id }];
    if (membership?.isLead) or.push(...socialClientsOnly(membership.departmentIds ?? []).OR);
    if (scope && typeof scope === "object") or.push({ departmentId: scope.departmentId });
    visibility = { OR: or };
  }
  return { AND: [visibility, { deletedAt: opts?.trashed ? { not: null } : null }] };
}

/**
 * Deleting (and restoring from Trash). Admins and a Clients "Delete" grant
 * covering the client can always. Beyond that a Social Media client needs a
 * Social Media lead, and another department's client can be deleted by whoever
 * added it.
 */
export function canDeleteSocialClient(
  user: PermissionUser,
  membership: SocialMembership | null,
  client: { createdById: string; departmentId: string | null },
  deleteScope: "all" | { departmentId: string } | null,
  socialDepartmentIds: string[]
): boolean {
  if (isAdmin(user) || deleteScope === "all") return true;
  if (deleteScope && client.departmentId === deleteScope.departmentId) return true;
  if (isSocialClient(client, socialDepartmentIds)) return !!membership?.isLead;
  return client.createdById === user.id;
}

export function canAccessSocialClient(
  user: PermissionUser,
  membership: SocialMembership | null,
  client: { createdById: string; assignedToId: string | null; departmentId: string | null }
): boolean {
  if (isAdmin(user)) return true;
  if (membership?.isLead && isSocialClient(client, membership.departmentIds ?? [])) return true;
  return client.createdById === user.id || client.assignedToId === user.id;
}
