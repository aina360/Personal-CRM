import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { dateFromKey } from "@/lib/attendance";
import { websiteBodySchema } from "@/lib/websites";
import { getWebsiteAccess, serializeWebsite, websiteSelect } from "@/lib/websites-access";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await getWebsiteAccess(user)).canUpdate) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  const parsed = websiteBodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  const { hostingRenewalDate, ...body } = parsed.data;

  const existing = await db.website.findUnique({ where: { id }, select: { id: true } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const website = await db.website.update({
    where: { id },
    data: { ...body, hostingRenewalDate: hostingRenewalDate ? dateFromKey(hostingRenewalDate) : null },
    select: websiteSelect,
  });
  return NextResponse.json({ website: serializeWebsite(website) });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await getWebsiteAccess(user)).canDelete) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  const existing = await db.website.findUnique({ where: { id }, select: { id: true } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await db.website.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
