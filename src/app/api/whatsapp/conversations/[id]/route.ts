import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getWhatsAppAccess } from "@/lib/whatsapp-access";
import { getVartifyConversation, listVartifyMessages, markVartifyConversationRead, sendWhatsApp, VartifyError } from "@/lib/vartify";
import { broadcastWhatsAppChange, findLeadsByPhones } from "@/lib/whatsapp-leads";

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

function conversationId(raw: string) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/**
 * One chat with its latest 100 messages. Opening it clears the unread badge
 * and sends the customer the blue ticks, the same as reading it in Vartify.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return fail("Unauthorized", 401);
  if (!(await getWhatsAppAccess(user)).canRead) return fail("Forbidden", 403);
  const id = conversationId((await params).id);
  if (!id) return fail("Not found", 404);

  try {
    const conversation = await getVartifyConversation(id);
    if (!conversation) return fail("Not found", 404);
    const [messages, leads] = await Promise.all([listVartifyMessages(id), findLeadsByPhones([conversation.phone])]);
    if (conversation.unreadCount > 0) {
      await markVartifyConversationRead(id).catch(() => {});
      await broadcastWhatsAppChange(id).catch(() => {});
    }
    return NextResponse.json({
      conversation: { ...conversation, unreadCount: 0, lead: (conversation.phone && leads.get(conversation.phone)) || null },
      messages,
    });
  } catch (err) {
    if (err instanceof VartifyError) return fail(err.message, 502);
    throw err;
  }
}

const sendSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("text"), text: z.string().trim().min(1).max(4096) }),
  z.object({
    kind: z.literal("template"),
    templateName: z.string().trim().min(1).max(512),
    templateLanguage: z.string().trim().max(16).optional(),
    templateVars: z.array(z.string().trim().min(1, "Fill in every blank").max(1024)).max(20),
  }),
]);

/**
 * Replies from Aina Tech's number to this chat's own number — never one sent
 * with the request. Needs the WhatsApp module's Update access. When the
 * number belongs to a lead, the send is noted in the lead's activity too.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return fail("Unauthorized", 401);
  if (!(await getWhatsAppAccess(user)).canReply) return fail("You can read WhatsApp chats but not reply. Ask an Admin for WhatsApp Update access.", 403);
  const id = conversationId((await params).id);
  if (!id) return fail("Not found", 404);

  const parsed = sendSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const d = parsed.data;

  try {
    const conversation = await getVartifyConversation(id);
    if (!conversation?.phone) return fail("Not found", 404);
    if (d.kind === "text" && !conversation.windowOpen) {
      return fail("They haven't messaged in the last 24 hours, so WhatsApp only allows an approved template now.", 409);
    }

    await sendWhatsApp({
      phone: conversation.phone,
      name: conversation.contactName,
      sentBy: [user.name, user.surname].filter(Boolean).join(" "),
      content:
        d.kind === "text"
          ? { kind: "text", text: d.text }
          : { kind: "template", templateName: d.templateName, templateVars: d.templateVars, templateLanguage: d.templateLanguage },
    });

    const lead = (await findLeadsByPhones([conversation.phone])).get(conversation.phone);
    if (lead) {
      await db.leadActivity.create({
        data: {
          leadId: lead.id,
          actorId: user.id,
          action: "whatsapp_sent",
          meta: d.kind === "text" ? { kind: "text" } : { kind: "template", template: d.templateName },
        },
      });
    }
    await broadcastWhatsAppChange(id).catch(() => {});
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof VartifyError) return fail(err.message, err.status === 409 ? 409 : 502);
    throw err;
  }
}
