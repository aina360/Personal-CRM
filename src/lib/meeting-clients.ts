import { db } from "@/lib/db";
import type { PermissionUser } from "@/lib/permissions";
import { visibleClientsFor } from "@/lib/social-media";
import { pickCrmDepartmentIds } from "@/lib/crm-department";

/** The meeting form only offers the CRM department's clients, and only those this person can see on the Clients page. */
async function crmClientsWhere(user: PermissionUser) {
  const access = await visibleClientsFor(user);
  if (!access) return null;
  const departments = await db.department.findMany({ select: { id: true, name: true, slug: true } });
  return { AND: [access.where, { departmentId: { in: pickCrmDepartmentIds(departments) } }] };
}

/** The CRM-department clients this person may pick for a meeting, by name. */
export async function listMeetingClients(user: PermissionUser) {
  const where = await crmClientsWhere(user);
  if (!where) return [];
  const clients = await db.socialClient.findMany({ where, select: { id: true, name: true }, orderBy: { name: "asc" } });
  return clients;
}

/** Whether `clientId` is one this person may attach to a meeting. */
export async function canPickMeetingClient(user: PermissionUser, clientId: string) {
  const where = await crmClientsWhere(user);
  if (!where) return false;
  return (await db.socialClient.count({ where: { AND: [where, { id: clientId }] } })) > 0;
}
