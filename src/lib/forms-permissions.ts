import type { PermissionUser } from "@/lib/permissions";
import type { Prisma } from "@/generated/prisma/client";

/**
 * Pure department-scoping rules for Forms, kept apart from forms.ts for the
 * same reason as social-media-permissions.ts: that file imports db.ts, so
 * nothing in it can be unit tested without a live database.
 */

/** How far someone's right to manage forms reaches: every department, their own department only, or not at all. */
export type FormScope = "all" | "department" | null;

export interface FormOwnership {
  createdById: string;
  departmentId: string | null;
}

export interface FormAudience extends FormOwnership {
  viewerDepartments: { departmentId: string }[];
}

/**
 * Whether `form` falls inside this management scope. A department-scoped
 * manager gets their own department's forms; a form with no department yet
 * stays with whoever created it, so it can't leak across departments.
 */
export function isFormInScope(user: PermissionUser, scope: FormScope, form: FormOwnership): boolean {
  if (scope === "all") return true;
  if (!scope) return false;
  if (form.departmentId) return form.departmentId === user.departmentId;
  return form.createdById === user.id;
}

/** Seeing a form and its submissions: anyone who manages it, plus members of its own department or a department it was shared with. */
export function isFormVisible(user: PermissionUser, scope: FormScope, form: FormAudience): boolean {
  if (isFormInScope(user, scope, form)) return true;
  if (!user.departmentId) return false;
  return form.departmentId === user.departmentId || form.viewerDepartments.some((v) => v.departmentId === user.departmentId);
}

/** isFormInScope as a database filter. */
export function formInScopeWhere(user: PermissionUser, scope: FormScope): Prisma.FormWhereInput {
  if (scope === "all") return {};
  if (!scope) return { id: { in: [] } };
  const unassignedOwn = { departmentId: null, createdById: user.id };
  return user.departmentId ? { OR: [{ departmentId: user.departmentId }, unassignedOwn] } : unassignedOwn;
}

/** isFormVisible as a database filter. An empty OR matches nothing. */
export function formVisibleWhere(user: PermissionUser, scope: FormScope): Prisma.FormWhereInput {
  if (scope === "all") return {};
  const either: Prisma.FormWhereInput[] = scope ? [formInScopeWhere(user, scope)] : [];
  if (user.departmentId) {
    either.push({ departmentId: user.departmentId }, { viewerDepartments: { some: { departmentId: user.departmentId } } });
  }
  return { OR: either };
}
