import { randomBytes } from "crypto";
import { db } from "@/lib/db";
import { isAdmin, type PermissionUser } from "@/lib/permissions";
import { getSocialMembership } from "@/lib/social-media";
import { isSocialMediaLead } from "@/lib/social-media-permissions";
import { getCrmMembership, isCrmLead } from "@/lib/crm-team";
import { moduleAccessScope } from "@/lib/module-permissions-store";
import { formInScopeWhere, formVisibleWhere, isFormInScope, isFormVisible, type FormAudience, type FormScope } from "@/lib/forms-permissions";
import type { ModuleAction } from "@/lib/module-permissions";
import { TRASH_RETENTION_DAYS, trashExpiresAt, type TrashActionResult, type TrashItem } from "@/lib/trash-types";

/**
 * How far this user can build/edit/delete forms for one action. Company
 * Admins, and a FORMS grant with "All departments" on, reach every form. A
 * Social Media or CRM team lead, or any other FORMS grant, reaches their own
 * department's only.
 */
export async function formScope(user: PermissionUser, action: ModuleAction = "READ"): Promise<FormScope> {
  if (isAdmin(user)) return "all";
  const grant = await moduleAccessScope(user, "FORMS", action);
  if (grant === "all") return "all";
  if (grant) return "department";
  const [socialMembership, crmMembership] = await Promise.all([getSocialMembership(user.id), getCrmMembership(user.id)]);
  return isSocialMediaLead(user, socialMembership) || isCrmLead(user, crmMembership) ? "department" : null;
}

/**
 * Whether this user can manage forms at all — the gate for opening the page or
 * creating a new one. Anything touching one particular form must use
 * canManageForm instead, which also checks the form's department.
 */
export async function canManageForms(user: PermissionUser, action: ModuleAction = "READ"): Promise<boolean> {
  return (await formScope(user, action)) !== null;
}

export async function canManageForm(user: PermissionUser, formId: string, action: ModuleAction): Promise<boolean> {
  const scope = await formScope(user, action);
  // An all-department scope needs no lookup, and lets the caller answer a missing id with its own 404.
  if (scope !== "department") return scope === "all";
  const form = await db.form.findUnique({ where: { id: formId }, select: { createdById: true, departmentId: true } });
  return !!form && isFormInScope(user, scope, form);
}

/** Viewing one specific form and its submissions — see isFormVisible. */
export async function canViewForm(user: PermissionUser, form: FormAudience): Promise<boolean> {
  return isFormVisible(user, await formScope(user), form);
}

/** Gates the /forms page and its sidebar link: form managers, plus anyone with at least one live form they can see. */
export async function hasAnyFormAccess(user: PermissionUser): Promise<boolean> {
  if (await canManageForms(user)) return true;
  const match = await db.form.findFirst({ where: { deletedAt: null, ...formVisibleWhere(user, null) }, select: { id: true } });
  return !!match;
}

/** Hex characters long enough that a brute-force guess is infeasible, short enough to stay a reasonable URL. */
export const FORM_SLUG_PATTERN = /^[0-9a-f]{12}$/;

/**
 * A fresh, unique public URL segment (/f/<slug>) — a random hash, not derived
 * from the title, so a form's link can't be guessed from its name (an
 * "Appointment Form" shouldn't be reachable by anyone who thinks to try
 * /f/appointment-form). `Form.slug` is also `@unique` in the schema, so the
 * collision check here is about not wasting a round trip on an unlucky
 * collision, not the only thing enforcing uniqueness.
 */
export async function uniqueFormSlug(): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = randomBytes(6).toString("hex");
    const existing = await db.form.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!existing) return candidate;
  }
  throw new Error("Couldn't generate a unique form link — try again");
}

/** True if a Prisma error is a unique-constraint violation (P2002) — used to retry a slug collision at create time. */
export function isUniqueConstraintError(err: unknown): boolean {
  return !!err && typeof err === "object" && "code" in err && err.code === "P2002";
}

/* ------------------------------- Trash ------------------------------- */

/** Every trashed form this user can manage — same department scope as the live list. */
export async function listTrashedFormsFor(user: PermissionUser): Promise<TrashItem[]> {
  const scope = await formScope(user);
  if (!scope) return [];
  const forms = await db.form.findMany({
    where: { deletedAt: { not: null }, ...formInScopeWhere(user, scope) },
    include: { deletedBy: { select: { id: true, name: true } } },
    orderBy: { deletedAt: "desc" },
  });
  return forms.map((f) => ({
    id: f.id,
    module: "forms",
    moduleLabel: "Forms",
    title: f.title,
    subtitle: f.description,
    deletedAt: f.deletedAt!.toISOString(),
    deletedBy: f.deletedBy,
    expiresAt: trashExpiresAt(f.deletedAt!).toISOString(),
  }));
}

/** Clears the trash flag, putting the form back exactly as it was. */
export async function restoreForm(user: PermissionUser, formId: string): Promise<TrashActionResult> {
  if (!(await canManageForm(user, formId, "DELETE"))) return "forbidden";
  const form = await db.form.findUnique({ where: { id: formId } });
  if (!form || !form.deletedAt) return "not_found";

  await db.form.update({ where: { id: formId }, data: { deletedAt: null, deletedById: null } });
  return "ok";
}

/** Same permission as deleting it in the first place — cascades to its fields/submissions, like the live DELETE route. */
export async function purgeForm(user: PermissionUser, formId: string): Promise<TrashActionResult> {
  if (!(await canManageForm(user, formId, "DELETE"))) return "forbidden";
  const form = await db.form.findUnique({ where: { id: formId } });
  if (!form || !form.deletedAt) return "not_found";

  await db.form.delete({ where: { id: formId } });
  return "ok";
}

/** The 30-day auto-purge job's actual work. */
export async function purgeExpiredForms(): Promise<number> {
  const cutoff = new Date(Date.now() - TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const { count } = await db.form.deleteMany({ where: { deletedAt: { lte: cutoff } } });
  return count;
}
