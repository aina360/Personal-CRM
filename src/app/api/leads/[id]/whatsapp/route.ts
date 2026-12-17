import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getLeadForUser } from "@/lib/leads";
import {
  findVartifyConversationByPhone,
  getVartifyConfig,
  listVartifyMessages,
  markVartifyConversationRead,
  sendWhatsApp,
  VartifyError,
} from "@/lib/vartify";
import { toE164 } from "@/lib/vartify-core";

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

/**
 * The lead's WhatsApp chat with Aina Tech's number, read live from Vartify
 * (Vartify keeps the history; the CRM doesn't copy it). Opening it clears the
 * unread badge in Vartify and sends the customer the blue ticks. Anyone who
 * can see the lead can read the chat.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return fail("Unauthorized", 401);

  const { id } = await params;
  const lead = await getLeadForUser(user, id, "READ");
  if (lead === "forbidden") return fail("Forbidden", 403);
  if (!lead) return fail("Not found", 404);

  if (!(await getVartifyConfig())) return NextResponse.json({ connected: false });

  const phone = toE164(lead.phone);
  if (!phone) return NextResponse.json({ connected: true, phone: null, conversation: null, messages: [] });

  try {
    const conversation = await findVartifyConversationByPhone(phone);
    const messages = conversation ? await listVartifyMessages(conversation.id) : [];
    if (conversation && conversation.unreadCount > 0) {
      await markVartifyConversationRead(conversation.id).catch(() => {});
    }
    return NextResponse.json({
      connected: true,
      phone,
      conversation: conversation && { id: conversation.id, windowOpen: conversation.windowOpen, lastInboundAt: conversation.lastInboundAt },
      messages,
    });
  } catch (err) {
    if (err instanceof VartifyError) return fail(err.message, 502);
    throw err;
  }
}

const sendSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("text"),
    text: z.string().trim().min(1).max(4096),
    // Set when the text is one of the SOP messages (Send message dialog).
    code: z.string().max(10).optional(),
    title: z.string().max(200).optional(),
  }),
  z.object({
    kind: z.literal("template"),
    templateName: z.string().trim().min(1).max(512),
    templateLanguage: z.string().trim().max(16).optional(),
    templateVars: z.array(z.string().trim().min(1, "Fill in every blank").max(1024)).max(20),
  }),
]);

/**
 * Sends from Aina Tech's WhatsApp number to the number saved on the lead —
 * never a number supplied with the request — and records it on the lead.
 * Needs edit access to the lead, same as sending its SOP email.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return fail("Unauthorized", 401);

  const { id } = await params;
  const lead = await getLeadForUser(user, id, "UPDATE");
  if (lead === "forbidden") return fail("Forbidden", 403);
  if (!lead) return fail("Not found", 404);
  if (!toE164(lead.phone)) return fail("Add a valid phone number to the lead first");

  const parsed = sendSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const d = parsed.data;

  const senderName = [user.name, user.surname].filter(Boolean).join(" ");
  try {
    await sendWhatsApp({
      phone: lead.phone!,
      name: lead.name,
      sentBy: senderName,
      content:
        d.kind === "text"
          ? { kind: "text", text: d.text }
          : { kind: "template", templateName: d.templateName, templateVars: d.templateVars, templateLanguage: d.templateLanguage },
    });
  } catch (err) {
    if (err instanceof VartifyError) return fail(err.message, err.status === 409 ? 409 : 502);
    throw err;
  }

  await db.leadActivity.create({
    data: {
      leadId: lead.id,
      actorId: user.id,
      action: "whatsapp_sent",
      meta:
        d.kind === "text"
          ? { kind: "text", ...(d.code && { code: d.code, title: d.title ?? "" }) }
          : { kind: "template", template: d.templateName },
    },
  });

  return NextResponse.json({ ok: true });
}
