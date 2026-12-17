import { db } from "@/lib/db";
import { notifyAndPush } from "@/lib/notify";
import { getVartifyConversation, sendWhatsApp, VartifyError } from "@/lib/vartify";
import {
  isWelcomeVarField,
  parseWelcomeByProduct,
  pickWelcomeTemplate,
  toE164,
  welcomeTemplateVars,
  type WelcomeChoice,
} from "@/lib/vartify-core";

/**
 * Where Aina Tech's WhatsApp (Vartify) meets Leads: which lead a chat belongs
 * to, the alert when a lead replies, and the new-lead welcome automation.
 */

/**
 * The lead with this WhatsApp number. Lead phones are typed freely ("98765
 * 43210", "+91-98765-43210"), so this narrows by the last 10 digits in SQL and
 * then compares the normalised number. The most recently touched lead wins
 * when two share a number.
 */
export async function findLeadByPhone(e164: string) {
  const last10 = e164.replace(/\D/g, "").slice(-10);
  if (last10.length < 7) return null;
  // Only the last four digits, so separators earlier in a typed number
  // ("987-654-3210", "98765 43210") don't hide the match.
  const tail = last10.slice(-4);
  const candidates = await db.lead.findMany({
    where: { deletedAt: null, phone: { contains: tail } },
    orderBy: { updatedAt: "desc" },
    take: 200,
    select: { id: true, name: true, phone: true, assignedToId: true, createdById: true },
  });
  return candidates.find((l) => toE164(l.phone) === e164) ?? null;
}

/**
 * Handles one message.received webhook after it has been stored: asks Vartify
 * whose conversation it is (the webhook itself carries no phone number), ties
 * it to the lead with that number, and tells the lead's owner. Runs after the
 * webhook has already been answered, so Vartify never waits on it.
 */
export async function processInboundWhatsApp(inboundId: string) {
  const inbound = await db.whatsAppInbound.findUnique({ where: { id: inboundId } });
  if (!inbound) return;

  const conversation = await getVartifyConversation(inbound.conversationId);
  if (!conversation?.phone) return;

  const lead = await findLeadByPhone(conversation.phone);
  await db.whatsAppInbound.update({
    where: { id: inbound.id },
    data: { phone: conversation.phone, leadId: lead?.id ?? null },
  });
  if (!lead) return;

  const recipient = lead.assignedToId ?? lead.createdById;
  const preview = (inbound.body ?? "").trim() || "Sent a file";
  await notifyAndPush(
    recipient,
    "whatsapp_reply",
    { leadId: lead.id, leadName: lead.name, preview: preview.slice(0, 140) },
    {
      title: `WhatsApp from ${lead.name}`,
      body: preview.slice(0, 140),
      url: "/leads",
      tag: `whatsapp-${lead.id}`,
    }
  );
}

/**
 * Automation: sends the welcome template chosen under WhatsApp Settings to a
 * lead that was just created — its product's own template when one is set,
 * otherwise the default. Quietly does nothing when the automation is
 * off, WhatsApp isn't connected, the lead has no usable number, or a
 * template variable would come out blank. A failure is logged on the lead's
 * activity so the team can see it didn't go.
 */
export async function sendWelcomeWhatsApp(leadId: string) {
  try {
    const settings = await db.whatsAppSettings.findUnique({ where: { id: "default" } });
    if (!settings) return;
    const byProduct = parseWelcomeByProduct(settings.welcomeByProduct);
    const fallback: WelcomeChoice | null = settings.welcomeTemplate
      ? {
          template: settings.welcomeTemplate,
          language: settings.welcomeTemplateLang,
          vars: Array.isArray(settings.welcomeTemplateVars) ? settings.welcomeTemplateVars.filter(isWelcomeVarField) : [],
        }
      : null;
    if (!fallback && Object.keys(byProduct).length === 0) return;

    const lead = await db.lead.findUnique({
      where: { id: leadId },
      select: {
        id: true,
        name: true,
        company: true,
        product: true,
        phone: true,
        deletedAt: true,
        createdById: true,
        assignedTo: { select: { name: true, surname: true } },
      },
    });
    if (!lead || lead.deletedAt || !toE164(lead.phone)) return;

    const choice = pickWelcomeTemplate(lead.product, byProduct, fallback);
    if (!choice) return;
    const assignee = lead.assignedTo ? [lead.assignedTo.name, lead.assignedTo.surname].filter(Boolean).join(" ") : null;
    const vars = welcomeTemplateVars(choice.vars, lead, assignee);
    if (!vars) return;

    let error: string | null = null;
    try {
      await sendWhatsApp({
        phone: lead.phone!,
        name: lead.name,
        sentBy: "Aina CRM automation",
        content: { kind: "template", templateName: choice.template, templateVars: vars, templateLanguage: choice.language },
      });
    } catch (err) {
      error = err instanceof VartifyError ? err.message : "Unexpected error";
      if (!(err instanceof VartifyError)) console.error("[whatsapp welcome]", err);
    }

    await db.leadActivity.create({
      data: {
        leadId: lead.id,
        actorId: lead.createdById,
        action: error ? "whatsapp_failed" : "whatsapp_sent",
        meta: { automation: true, template: choice.template, ...(error && { error }) },
      },
    });
  } catch (err) {
    // Never let the automation break whatever created the lead.
    console.error("[whatsapp welcome] failed", err);
  }
}
