import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";
import { isMailConfigured } from "@/lib/mailer";
import { getVartifyConfig, listVartifyTemplates, VartifyError } from "@/lib/vartify";
import {
  STAGE_MESSAGE_DEFAULTS,
  STAGE_MESSAGE_STATUSES,
  STAGE_VAR_FIELDS,
  parseStageVars,
} from "@/lib/stage-messages-core";

/** What Admin → Stage messages shows: each stage's saved message, or the blueprint's suggestion (off) when none is saved. */
async function snapshot() {
  const [rows, mailConfigured, vartify] = await Promise.all([
    db.leadStageMessage.findMany(),
    isMailConfigured(),
    getVartifyConfig(),
  ]);
  const byStatus = new Map(rows.map((r) => [r.status, r]));
  return {
    mailConfigured,
    whatsappConnected: !!vartify,
    fields: STAGE_VAR_FIELDS,
    stages: STAGE_MESSAGE_STATUSES.map((status) => {
      const d = STAGE_MESSAGE_DEFAULTS[status];
      const row = byStatus.get(status);
      return {
        status,
        label: d.label,
        hint: d.hint,
        suggestedTemplate: d.template,
        saved: !!row,
        whatsappTemplate: row ? row.whatsappTemplate : null,
        whatsappLang: row?.whatsappLang ?? null,
        whatsappVars: row ? parseStageVars(row.whatsappVars) : d.vars,
        emailEnabled: row?.emailEnabled ?? false,
        emailSubject: row ? row.emailSubject : d.email.subject,
        emailBody: row ? row.emailBody : d.email.body,
      };
    }),
  };
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.json(await snapshot());
}

const varSchema = z.union([
  z.object({ field: z.enum(STAGE_VAR_FIELDS.map((f) => f.key) as [string, ...string[]]) }),
  z.object({ text: z.string().trim().max(1024) }),
]);

const putSchema = z.object({
  status: z.enum(STAGE_MESSAGE_STATUSES),
  whatsappTemplate: z.string().trim().max(512).nullable(),
  whatsappLang: z.string().trim().max(16).nullable(),
  whatsappVars: z.array(varSchema).max(20),
  emailEnabled: z.boolean(),
  emailSubject: z.string().trim().max(255),
  emailBody: z.string().trim().max(10000),
});

export async function PUT(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = putSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  const d = parsed.data;
  if (d.emailEnabled && (!d.emailSubject || !d.emailBody)) {
    return NextResponse.json({ error: "Give the email a subject and a message, or switch it off." }, { status: 400 });
  }

  const template = d.whatsappTemplate || null;
  if (template) {
    // Only an approved template with exactly as many blanks as were filled can go out.
    try {
      const approved = await listVartifyTemplates();
      const t = approved.find((x) => x.name === template && (!d.whatsappLang || x.language === d.whatsappLang));
      if (!t) return NextResponse.json({ error: `"${template}" isn't an approved template yet.` }, { status: 400 });
      if (t.variableCount !== d.whatsappVars.length) {
        return NextResponse.json({ error: `"${template}" has ${t.variableCount} blanks; choose what fills each one.` }, { status: 400 });
      }
      if (d.whatsappVars.some((v) => "text" in v && !v.text)) {
        return NextResponse.json({ error: "Type the fixed text for every blank set to fixed text." }, { status: 400 });
      }
    } catch (err) {
      if (err instanceof VartifyError) return NextResponse.json({ error: err.message }, { status: 502 });
      throw err;
    }
  }

  const data = {
    whatsappTemplate: template,
    whatsappLang: template ? d.whatsappLang : null,
    whatsappVars: template ? d.whatsappVars : [],
    emailEnabled: d.emailEnabled,
    emailSubject: d.emailSubject,
    emailBody: d.emailBody,
    updatedById: user.id,
  };
  await db.leadStageMessage.upsert({ where: { status: d.status }, create: { status: d.status, ...data }, update: data });
  return NextResponse.json(await snapshot());
}
