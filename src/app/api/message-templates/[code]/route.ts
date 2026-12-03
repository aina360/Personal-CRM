import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";
import { DEFAULT_MESSAGE_TEMPLATES } from "@/lib/message-templates";

const bodySchema = z.object({
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(5000),
});

function isKnownCode(code: string) {
  return DEFAULT_MESSAGE_TEMPLATES.some((t) => t.code === code);
}

/** Admin only — saves this wording as the message everyone starts from. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { code } = await params;
  if (!isKnownCode(code)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a subject and a message" }, { status: 400 });

  const data = { ...parsed.data, updatedById: user.id };
  await db.clientMessageTemplate.upsert({ where: { code }, create: { code, ...data }, update: data });
  return NextResponse.json({ ok: true });
}

/** Admin only — goes back to the SOP wording. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { code } = await params;
  await db.clientMessageTemplate.deleteMany({ where: { code } });
  return NextResponse.json({ ok: true });
}
