import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getLeadForUser } from "@/lib/leads";
import { sendMail } from "@/lib/mailer";
import { ATTACHMENT_REQUIRED_CODES, DEFAULT_MESSAGE_TEMPLATES, unfilledPlaceholders } from "@/lib/message-templates";

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

const fieldsSchema = z.object({
  code: z.string(),
  channel: z.enum(["email", "whatsapp"]),
  subject: z.string().trim().max(200),
  // A multipart form sends each line break as CRLF; count it as the one character the editor did.
  body: z
    .string()
    .transform((s) => s.replace(/\r\n/g, "\n"))
    .pipe(z.string().trim().min(1).max(5000)),
});

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

function textToHtml(text: string) {
  const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:14px;line-height:1.6;color:#111;white-space:pre-wrap;">${escaped}</div>`;
}

/**
 * Sends a client message by email, or records that one was handed to WhatsApp
 * (the browser opens WhatsApp itself, so the CRM can't know it was sent).
 * Either way it lands in the lead's activity log. The email only ever goes to
 * the address saved on the lead, never one supplied with the request.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return fail("Unauthorized", 401);

  const { id } = await params;
  const lead = await getLeadForUser(user, id, "UPDATE");
  if (lead === "forbidden") return fail("Forbidden", 403);
  if (!lead) return fail("Not found", 404);

  const form = await req.formData().catch(() => null);
  if (!form) return fail("Invalid input");
  const parsed = fieldsSchema.safeParse(Object.fromEntries(["code", "channel", "subject", "body"].map((k) => [k, form.get(k)])));
  if (!parsed.success) return fail("Invalid input");
  const { code, channel, subject, body } = parsed.data;

  const template = DEFAULT_MESSAGE_TEMPLATES.find((t) => t.code === code);
  if (!template) return fail("Unknown message");

  const left = unfilledPlaceholders(body, channel === "email" ? subject : "");
  if (left.length > 0) return fail(`Fill in ${left.join(", ")} before sending`);

  let attachmentName: string | null = null;
  if (channel === "email") {
    if (!lead.email) return fail("This lead has no email address");
    if (!subject) return fail("Enter a subject");

    const file = form.get("attachment");
    let attachment: { filename: string; content: Buffer; contentType: string } | undefined;
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_ATTACHMENT_BYTES) return fail("The attachment must be 5 MB or smaller");
      const content = Buffer.from(await file.arrayBuffer());
      if (content.subarray(0, 5).toString("latin1") !== "%PDF-") return fail("Only a PDF can be attached");
      attachment = { filename: file.name, content, contentType: "application/pdf" };
      attachmentName = file.name;
    }
    if (!attachment && ATTACHMENT_REQUIRED_CODES.has(code)) return fail("Attach the proposal PDF before sending");

    try {
      const sent = await sendMail({
        to: lead.email,
        subject,
        html: textToHtml(body),
        text: body,
        replyTo: user.email,
        attachments: attachment ? [attachment] : undefined,
      });
      if (!sent) return fail("Email isn't set up yet — an Admin can add it under Email Settings");
    } catch (err) {
      console.error("[lead message] send failed", err);
      return fail("The mail server didn't accept the email. Check Email Settings and try again.", 502);
    }
  }

  await db.leadActivity.create({
    data: {
      leadId: id,
      actorId: user.id,
      action: "message_sent",
      meta: { code, title: template.title, channel, ...(attachmentName && { attachment: attachmentName }) },
    },
  });

  return NextResponse.json({ ok: true });
}
