import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { getWhatsAppAccess } from "@/lib/whatsapp-access";
import { createVartifyTemplate, getVartifyConfig, listVartifyTemplates, VartifyError } from "@/lib/vartify";
import { TEMPLATE_LIMITS, templateDraftProblems, toVartifyTemplatePayload } from "@/lib/whatsapp-templates-core";

/**
 * Aina Tech's WhatsApp templates. By default only the approved ones, for any
 * signed-in user's template picker (a lead's chat). With ?all=1, every
 * template and Meta's verdict on it, for the WhatsApp page's Templates tab,
 * which needs the WhatsApp module's Read access.
 */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const all = req.nextUrl.searchParams.get("all") === "1";
  if (all && !(await getWhatsAppAccess(user)).canRead) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!(await getVartifyConfig())) return NextResponse.json({ connected: false, templates: [] });

  try {
    return NextResponse.json({ connected: true, templates: await listVartifyTemplates({ all }) });
  } catch (err) {
    if (err instanceof VartifyError) return NextResponse.json({ error: err.message }, { status: 502 });
    throw err;
  }
}

const draftSchema = z.object({
  name: z.string().trim().max(TEMPLATE_LIMITS.name),
  language: z.string().trim().min(2).max(8),
  category: z.enum(["UTILITY", "MARKETING"]),
  headerText: z.string().max(200).default(""),
  body: z.string().max(2000),
  bodyExamples: z.array(z.string().max(200)).max(10).default([]),
  footer: z.string().max(200).default(""),
  buttons: z
    .array(z.object({ type: z.enum(["QUICK_REPLY", "URL"]), text: z.string().max(100), url: z.string().max(2000).optional() }))
    .max(10)
    .default([]),
});

/**
 * Creates a template in Aina Tech's Vartify workspace and submits it to Meta.
 * Needs the WhatsApp module's Create access. The same checks as the form are
 * run again here, so nothing Meta would bounce for an obvious reason is sent.
 */
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await getWhatsAppAccess(user)).canCreateTemplates) {
    return NextResponse.json({ error: "Creating templates needs WhatsApp Create access. Ask an Admin." }, { status: 403 });
  }

  const parsed = draftSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid template" }, { status: 400 });
  const draft = parsed.data;
  const problems = templateDraftProblems(draft);
  if (problems.length) return NextResponse.json({ error: problems[0], problems }, { status: 400 });

  try {
    const created = await createVartifyTemplate(toVartifyTemplatePayload(draft));
    return NextResponse.json({ template: created }, { status: 201 });
  } catch (err) {
    if (err instanceof VartifyError) return NextResponse.json({ error: err.message }, { status: err.status === 422 ? 400 : 502 });
    throw err;
  }
}
