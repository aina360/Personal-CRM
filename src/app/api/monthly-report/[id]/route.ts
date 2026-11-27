import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { entryBodySchema } from "@/lib/monthly-report";
import { canReportOnClient, reportEntryInclude, serializeReportEntry } from "@/lib/monthly-report-access";
import { entryData } from "@/lib/monthly-report-data";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const existing = await db.clientReportEntry.findUnique({ where: { id }, select: { clientId: true } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const parsed = entryBodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  const body = parsed.data;

  // Needs rights on the client it is on now, and on the one it is being moved to.
  const allowed =
    (await canReportOnClient(user, existing.clientId, "UPDATE")) &&
    (body.clientId === existing.clientId || (await canReportOnClient(user, body.clientId, "UPDATE")));
  if (!allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  // Post lines are replaced wholesale, in one transaction, so a failed save never leaves an entry without any.
  const entry = await db.$transaction(async (tx) => {
    await tx.clientReportPost.deleteMany({ where: { entryId: id } });
    return tx.clientReportEntry.update({
      where: { id },
      data: {
        ...entryData(body),
        clientId: body.clientId,
        updatedById: user.id,
        posts: { create: body.posts.map((p, position) => ({ ...p, position })) },
      },
      include: reportEntryInclude,
    });
  });
  return NextResponse.json({ entry: serializeReportEntry(entry) });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const existing = await db.clientReportEntry.findUnique({ where: { id }, select: { clientId: true } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(await canReportOnClient(user, existing.clientId, "DELETE"))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  await db.clientReportEntry.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
