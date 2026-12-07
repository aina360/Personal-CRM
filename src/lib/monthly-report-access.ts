import { db } from "@/lib/db";
import type { PermissionUser } from "@/lib/permissions";
import { isModuleBlocked, moduleAccessScope } from "@/lib/module-permissions-store";
import type { ModuleAction } from "@/lib/module-permissions";
import { getSocialDepartmentIds, getSocialMembership, hasSocialMediaAccess, socialClientListWhere, socialClientsOnly } from "@/lib/social-media";
import { keyFromDate } from "@/lib/attendance";
import type { Prisma } from "@/generated/prisma/client";

/**
 * Which clients this person may act on for `action`, as a Prisma filter, or
 * null when the module isn't theirs at all.
 *
 * Same visibility as the Social Media client list: admins and Social Media leads
 * see every client, a team member sees the clients they created or are assigned
 * to, and a Monthly Report permission grant widens that to the grant holder's
 * department (or everything, if granted for all departments). A Permission
 * Manager block wins over all of it.
 */
export async function reportClientsWhere(user: PermissionUser, action: ModuleAction): Promise<Prisma.SocialClientWhereInput | null> {
  if (await isModuleBlocked(user, "MONTHLY_REPORT")) return null;
  const [membership, scope] = await Promise.all([getSocialMembership(user.id), moduleAccessScope(user, "MONTHLY_REPORT", action)]);
  if (!hasSocialMediaAccess(user, membership) && !scope) return null;
  const socialOnly = socialClientsOnly(await getSocialDepartmentIds());
  return { AND: [socialClientListWhere(user, membership, scope), socialOnly] } as Prisma.SocialClientWhereInput;
}

/** Whether `clientId` is one of the clients this person may act on for `action`. */
export async function canReportOnClient(user: PermissionUser, clientId: string, action: ModuleAction) {
  const where = await reportClientsWhere(user, action);
  if (!where) return false;
  return (await db.socialClient.count({ where: { AND: [where, { id: clientId }] } })) > 0;
}

export const reportEntryInclude = {
  client: { select: { id: true, name: true } },
  posts: { orderBy: { position: "asc" } },
  updatedBy: { select: { name: true, surname: true } },
} satisfies Prisma.ClientReportEntryInclude;

type EntryWithRelations = Prisma.ClientReportEntryGetPayload<{ include: typeof reportEntryInclude }>;

const key = (d: Date | null) => (d ? keyFromDate(d) : null);

/** Dates go out as "YYYY-MM-DD" keys so a timezone can never shift one by a day. */
export function serializeReportEntry(e: EntryWithRelations) {
  return {
    id: e.id,
    clientId: e.clientId,
    clientName: e.client.name,
    date: keyFromDate(e.date),
    title: e.title,
    script: e.script,
    caption: e.caption,
    pages: e.pages,
    editDueDate: key(e.editDueDate),
    postedOn: key(e.postedOn),
    postingTime: e.postingTime,
    notes: e.notes,
    updatedByName: e.updatedBy ? [e.updatedBy.name, e.updatedBy.surname].filter(Boolean).join(" ") : null,
    posts: e.posts.map((p) => ({
      platform: p.platform,
      type: p.type,
      status: p.status,
      postLink: p.postLink,
      views: p.views,
      reach: p.reach,
      likes: p.likes,
      followers: p.followers,
      leads: p.leads,
    })),
  };
}
