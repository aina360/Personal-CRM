import { db } from "@/lib/db";
import type { PermissionUser } from "@/lib/permissions";
import { isAdmin, isDepartmentAdmin } from "@/lib/permissions";
import { isSoftwareDepartment, websiteAccess, type WebsiteAccess } from "@/lib/websites";
import { keyFromDate } from "@/lib/attendance";
import type { Prisma } from "@/generated/prisma/client";

/** Everything this person may do with Websites (all false when the module isn't theirs). */
export async function getWebsiteAccess(user: PermissionUser & { department?: { name: string; slug: string } | null }): Promise<WebsiteAccess> {
  const row = isAdmin(user)
    ? null
    : await db.userModulePermission.findUnique({
        where: { userId_module: { userId: user.id, module: "WEBSITES" } },
        select: { blocked: true, canCreate: true, canRead: true, canUpdate: true, canDelete: true },
      });
  return websiteAccess({
    isAdmin: isAdmin(user),
    isDepartmentAdmin: isDepartmentAdmin(user),
    inSoftwareDepartment: isSoftwareDepartment(user.department),
    blocked: !!row?.blocked,
    grant: row,
  });
}

export const websiteSelect = {
  id: true,
  companyName: true,
  websiteUrl: true,
  status: true,
  hostingRenewalDate: true,
  notes: true,
} satisfies Prisma.WebsiteSelect;

type WebsiteRow = Prisma.WebsiteGetPayload<{ select: typeof websiteSelect }>;

/** Dates go out as "YYYY-MM-DD" keys so a timezone can never shift one by a day. */
export function serializeWebsite(w: WebsiteRow) {
  return { ...w, hostingRenewalDate: w.hostingRenewalDate ? keyFromDate(w.hostingRenewalDate) : null };
}

export type WebsiteRecord = ReturnType<typeof serializeWebsite>;
