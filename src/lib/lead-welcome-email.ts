import { z } from "zod";
import { db } from "@/lib/db";
import { sendMail } from "@/lib/mailer";
import { emailLayout, getCompanyBrand } from "@/lib/email-template";
import { DEFAULT_WELCOME_EMAIL, fillWelcomeEmail, welcomeEmailBodyHtml } from "@/lib/lead-welcome-core";

const SETTINGS_ID = "default";

/** The saved welcome email, or the built-in wording (switched off) when none has been saved yet. */
export async function getWelcomeEmailSettings() {
  const row = await db.leadWelcomeEmail.findUnique({ where: { id: SETTINGS_ID } });
  return {
    enabled: row?.enabled ?? false,
    subject: row?.subject ?? DEFAULT_WELCOME_EMAIL.subject,
    body: row?.body ?? DEFAULT_WELCOME_EMAIL.body,
  };
}

const emailSchema = z.string().email();

/**
 * Automation: emails a lead that was just added in Leads, using the wording
 * from Email Settings. Quietly does nothing when it's switched off or the lead
 * has no valid email address. Replies go to the assigned person. The outcome
 * is noted in the lead's activity. Never throws.
 */
export async function sendWelcomeEmail(leadId: string) {
  try {
    const settings = await getWelcomeEmailSettings();
    if (!settings.enabled) return;

    const lead = await db.lead.findUnique({
      where: { id: leadId },
      select: {
        id: true,
        name: true,
        company: true,
        product: true,
        email: true,
        deletedAt: true,
        createdById: true,
        assignedTo: { select: { name: true, surname: true, email: true } },
      },
    });
    if (!lead || lead.deletedAt || !lead.email || !emailSchema.safeParse(lead.email).success) return;

    const assignee = lead.assignedTo ? [lead.assignedTo.name, lead.assignedTo.surname].filter(Boolean).join(" ") : null;
    const subject = fillWelcomeEmail(settings.subject, lead, assignee).replace(/\s+/g, " ").trim();
    const text = fillWelcomeEmail(settings.body, lead, assignee);

    let error: string | null = null;
    try {
      const sent = await sendMail({
        to: lead.email,
        subject,
        text,
        html: emailLayout({ brand: await getCompanyBrand(), heading: subject, bodyHtml: welcomeEmailBodyHtml(text) }),
        replyTo: lead.assignedTo?.email || undefined,
      });
      if (!sent) error = "Email (SMTP) isn't set up";
    } catch (err) {
      error = err instanceof Error ? err.message : "Unexpected error";
      console.error("[welcome email]", err);
    }

    await db.leadActivity.create({
      data: {
        leadId: lead.id,
        actorId: lead.createdById,
        action: error ? "email_failed" : "email_sent",
        meta: { automation: true, subject, ...(error && { error }) },
      },
    });
  } catch (err) {
    // Never let the automation break whatever created the lead.
    console.error("[welcome email] failed", err);
  }
}
