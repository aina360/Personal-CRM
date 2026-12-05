import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { canManageForm, canViewForm, formScope } from "@/lib/forms";
import { isFormInScope } from "@/lib/forms-permissions";
import { CONDITION_OPERATORS } from "@/lib/form-fields";
import { isModuleBlocked } from "@/lib/module-permissions-store";

const formInclude = {
  fields: { orderBy: { order: "asc" as const } },
  viewerDepartments: { select: { departmentId: true, department: { select: { id: true, name: true } } } },
  department: { select: { id: true, name: true } },
};

/** The builder (admin) loads a form this way; a viewer-department's submissions page also needs the field list to label columns. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const form = await db.form.findUnique({ where: { id }, include: formInclude });
  if (!form || form.deletedAt) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (!(await canViewForm(user, form))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const canEdit = isFormInScope(user, await formScope(user), form);

  return NextResponse.json({ form: { ...form, canEdit } });
}

const patchSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  isActive: z.boolean().optional(),
  /** When true, copying the link never rotates it — see Form.lockSlug. */
  lockSlug: z.boolean().optional(),
  /** Replaces the full set of departments (besides Admins) who can view this form's submissions. */
  viewerDepartmentIds: z.array(z.string()).optional(),
  /** Which department this form was built for — distinct from viewerDepartmentIds. Null clears it. */
  departmentId: z.string().nullable().optional(),
  /** Add each new response to Leads, optionally only those matching the condition — see Form.autoLead. */
  autoLead: z.boolean().optional(),
  autoLeadFieldId: z.string().nullable().optional(),
  autoLeadOperator: z.enum(CONDITION_OPERATORS.map((o) => o.value)).nullable().optional(),
  autoLeadValue: z.string().trim().max(500).nullable().optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  const { id } = await params;
  if (!user || !(await canManageForm(user, id, "UPDATE"))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const existing = await db.form.findUnique({ where: { id }, select: { id: true, deletedAt: true } });
  if (!existing || existing.deletedAt) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  const d = parsed.data;

  // Moving a form out of your own department would hand it to another one.
  if (d.departmentId !== undefined && d.departmentId !== user.departmentId && (await formScope(user, "UPDATE")) !== "all") {
    return NextResponse.json({ error: "Only an Admin can move a form to another department" }, { status: 403 });
  }

  if (d.autoLead && (await isModuleBlocked(user, "LEADS"))) {
    return NextResponse.json({ error: "You don't have access to Leads" }, { status: 403 });
  }

  if (d.departmentId) {
    const department = await db.department.findUnique({ where: { id: d.departmentId } });
    if (!department) return NextResponse.json({ error: "Department not found" }, { status: 404 });
  }

  await db.$transaction(async (tx) => {
    await tx.form.update({
      where: { id },
      data: {
        ...(d.title !== undefined && { title: d.title }),
        ...(d.description !== undefined && { description: d.description || null }),
        ...(d.isActive !== undefined && { isActive: d.isActive }),
        ...(d.lockSlug !== undefined && { lockSlug: d.lockSlug }),
        ...(d.departmentId !== undefined && { departmentId: d.departmentId }),
        ...(d.autoLead !== undefined && { autoLead: d.autoLead }),
        ...(d.autoLeadFieldId !== undefined && { autoLeadFieldId: d.autoLeadFieldId }),
        ...(d.autoLeadOperator !== undefined && { autoLeadOperator: d.autoLeadOperator }),
        ...(d.autoLeadValue !== undefined && { autoLeadValue: d.autoLeadValue }),
      },
    });
    if (d.viewerDepartmentIds !== undefined) {
      await tx.formViewerDepartment.deleteMany({ where: { formId: id } });
      if (d.viewerDepartmentIds.length > 0) {
        await tx.formViewerDepartment.createMany({
          data: d.viewerDepartmentIds.map((departmentId) => ({ formId: id, departmentId })),
        });
      }
    }
  });

  const form = await db.form.findUnique({ where: { id }, include: formInclude });
  return NextResponse.json({ form: { ...form, canEdit: true } });
}

/** Soft delete — moves the form to Trash rather than removing it. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  const { id } = await params;
  if (!user || !(await canManageForm(user, id, "DELETE"))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  await db.form.update({ where: { id }, data: { deletedAt: new Date(), deletedById: user.id } }).catch(() => null);
  return NextResponse.json({ ok: true });
}
