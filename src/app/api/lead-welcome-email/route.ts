import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";
import { isMailConfigured } from "@/lib/mailer";
import { getWelcomeEmailSettings } from "@/lib/lead-welcome-email";
import { WELCOME_EMAIL_PLACEHOLDERS } from "@/lib/lead-welcome-core";

const SETTINGS_ID = "default";

/** What the Email Settings page's welcome-email card shows. */
async function snapshot() {
  const [settings, mailConfigured] = await Promise.all([getWelcomeEmailSettings(), isMailConfigured()]);
  return { ...settings, mailConfigured, placeholders: WELCOME_EMAIL_PLACEHOLDERS };
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.json(await snapshot());
}

const putSchema = z.object({
  enabled: z.boolean(),
  subject: z.string().trim().min(1).max(255),
  body: z.string().trim().min(1).max(10000),
});

export async function PUT(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = putSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Subject and message can't be empty" }, { status: 400 });

  const data = { ...parsed.data, updatedById: user.id };
  await db.leadWelcomeEmail.upsert({
    where: { id: SETTINGS_ID },
    create: { id: SETTINGS_ID, ...data },
    update: data,
  });

  return NextResponse.json(await snapshot());
}
