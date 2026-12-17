import { z } from "zod";
import type { LeadStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { sendMail } from "@/lib/mailer";
import { emailLayout, getCompanyBrand } from "@/lib/email-template";
import { welcomeEmailBodyHtml } from "@/lib/lead-welcome-core";
import { sendWhatsApp, VartifyError } from "@/lib/vartify";
import { toE164 } from "@/lib/vartify-core";
import {
  STAGE_MESSAGE_DEFAULTS,
  fillStageEmail,
  isStageMessageStatus,
  parseStageVars,
  stageMessageDueAt,
  stageTemplateVars,
  type StageLead,
  type StageMessageStatus,
} from "@/lib/stage-messages-core";

/**
 * The stage-change messages (blueprint step 2): a lead moving into a stage is
 * queued here, and the minute sweep sends whatever is due. Nothing here ever
 * throws into the lead update that triggered it.
 */

/** A stage's saved message, or null when that stage sends nothing. */
async function getStageMessage(status: StageMessageStatus) {
  const row = await db.leadStageMessage.findUnique({ where: { status } });
  if (!row) return null;
  const sendsEmail = row.emailEnabled && !!row.emailSubject.trim() && !!row.emailBody.trim();
  if (!row.whatsappTemplate && !sendsEmail) return null;
  return { ...row, sendsEmail, vars: parseStageVars(row.whatsappVars) };
}

/**
 * Called when a lead's status changes. Queues the new stage's message (unless
 * the lead already got it), and cancels any other message of this lead still
 * waiting, since the lead has moved on from that stage.
 */
export async function queueStageMessage(leadId: string, status: LeadStatus, userId: string): Promise<{ queuedFor: Date } | null> {
  try {
    await db.leadStageMessageJob.updateMany({
      where: { leadId, state: "PENDING", status: { not: status } },
      data: { state: "CANCELLED", processedAt: new Date() },
    });
    if (!isStageMessageStatus(status) || !(await getStageMessage(status))) return null;

    const existing = await db.leadStageMessageJob.findUnique({ where: { leadId_status: { leadId, status } } });
    if (existing?.state === "SENT") return null;
    const dueAt = stageMessageDueAt(new Date());
    await db.leadStageMessageJob.upsert({
      where: { leadId_status: { leadId, status } },
      create: { leadId, status, dueAt, queuedById: userId },
      update: { state: "PENDING", dueAt, queuedById: userId, processedAt: null },
    });
    return { queuedFor: dueAt };
  } catch (err) {
    console.error("[stage message] queue failed", err);
    return null;
  }
}

const emailSchema = z.string().email();

/**
 * Sends every stage message that is due, a few at a time so a backlog after
 * a quiet night stays under Vartify's 60 requests a minute. Each job is
 * claimed before sending, so overlapping sweeps never send twice.
 */
export async function processDueStageMessages(limit = 20): Promise<{ sent: number; cancelled: number }> {
  const due = await db.leadStageMessageJob.findMany({
    where: { state: "PENDING", dueAt: { lte: new Date() } },
    orderBy: { dueAt: "asc" },
    take: limit,
  });
  let sent = 0;
  let cancelled = 0;
  for (const job of due) {
    const claimed = await db.leadStageMessageJob.updateMany({
      where: { id: job.id, state: "PENDING" },
      data: { state: "SENT", processedAt: new Date() },
    });
    if (claimed.count !== 1) continue;
    try {
      const outcome = await sendStageMessage(job.leadId, job.status, job.queuedById);
      if (outcome === "cancelled") {
        await db.leadStageMessageJob.update({ where: { id: job.id }, data: { state: "CANCELLED" } });
        cancelled++;
      } else sent++;
    } catch (err) {
      console.error("[stage message] send failed", err);
    }
  }
  return { sent, cancelled };
}

async function sendStageMessage(leadId: string, status: LeadStatus, actorId: string): Promise<"sent" | "cancelled"> {
  if (!isStageMessageStatus(status)) return "cancelled";
  const lead = await db.lead.findUnique({
    where: { id: leadId },
    select: {
      id: true,
      name: true,
      company: true,
      product: true,
      email: true,
      phone: true,
      status: true,
      meetingDate: true,
      deletedAt: true,
      assignedTo: { select: { name: true, surname: true, email: true, mobile: true } },
    },
  });
  // Moved on, or deleted, while the message was waiting.
  if (!lead || lead.deletedAt || lead.status !== status) return "cancelled";
  const message = await getStageMessage(status);
  if (!message) return "cancelled";

  const stageLead: StageLead = {
    name: lead.name,
    company: lead.company,
    product: lead.product,
    email: lead.email,
    meetingDate: lead.meetingDate,
    assigneeName: lead.assignedTo ? [lead.assignedTo.name, lead.assignedTo.surname].filter(Boolean).join(" ") : null,
    assigneePhone: lead.assignedTo?.mobile ?? null,
  };
  const stage = STAGE_MESSAGE_DEFAULTS[status].label;
  const log = (action: string, meta: Record<string, unknown>) =>
    db.leadActivity.create({ data: { leadId, actorId, action, meta: { automation: true, stage, ...meta } as object } });

  if (message.whatsappTemplate && toE164(lead.phone)) {
    const filled = stageTemplateVars(message.vars, stageLead);
    if ("missing" in filled) {
      await log("whatsapp_failed", { template: message.whatsappTemplate, error: `${filled.missing} is empty, so it wasn't sent` });
    } else {
      let error: string | null = null;
      try {
        await sendWhatsApp({
          phone: lead.phone!,
          name: lead.name,
          sentBy: "Aina CRM automation",
          content: {
            kind: "template",
            templateName: message.whatsappTemplate,
            templateVars: filled.values,
            templateLanguage: message.whatsappLang,
          },
        });
      } catch (err) {
        error = err instanceof VartifyError ? err.message : "Unexpected error";
        if (!(err instanceof VartifyError)) console.error("[stage message whatsapp]", err);
      }
      await log(error ? "whatsapp_failed" : "whatsapp_sent", { template: message.whatsappTemplate, ...(error && { error }) });
    }
  }

  if (message.sendsEmail && lead.email && emailSchema.safeParse(lead.email).success) {
    const subject = fillStageEmail(message.emailSubject, stageLead).replace(/\s+/g, " ").trim();
    const text = fillStageEmail(message.emailBody, stageLead).trim();
    let error: string | null = null;
    try {
      const ok = await sendMail({
        to: lead.email,
        subject,
        text,
        html: emailLayout({ brand: await getCompanyBrand(), heading: subject, bodyHtml: welcomeEmailBodyHtml(text) }),
        replyTo: lead.assignedTo?.email || undefined,
      });
      if (!ok) error = "Email (SMTP) isn't set up";
    } catch (err) {
      error = err instanceof Error ? err.message : "Unexpected error";
      console.error("[stage message email]", err);
    }
    await log(error ? "email_failed" : "email_sent", { subject, ...(error && { error }) });
  }
  return "sent";
}
