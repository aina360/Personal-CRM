/**
 * Handing a Won lead over to delivery (blueprint step 3, "Becoming a
 * client"): which client category each product is, the product's first-30-day
 * milestones, and the handover task's checklist.
 *
 * No server imports: the Hand over dialog shows the same plan it creates.
 */

import { isLeadProduct, type LeadProduct } from "@/lib/lead-products";

export type HandoverClientCategory = "CRM" | "WEBSITE" | "WHATSAPP" | "SMM";

export interface HandoverPlan {
  category: HandoverClientCategory;
  /** The department the blueprint hands this product to, for the dialog's hint. */
  deliveredBy: string;
  /** Milestones from the blueprint, each due this many days after the handover. */
  milestones: { title: string; days: number }[];
}

export const HANDOVER_PLANS: Record<LeadProduct, HandoverPlan> = {
  "Aina CRM": {
    category: "CRM",
    deliveredBy: "Software department",
    milestones: [
      { title: "Workspace created; admin user set up", days: 3 },
      { title: "Users and old data imported; departments set", days: 14 },
      { title: "Team trained; first monthly review", days: 30 },
    ],
  },
  "Zoho CRM": {
    category: "CRM",
    deliveredBy: "CRM department",
    milestones: [
      { title: "Requirements document signed off", days: 3 },
      { title: "Modules, fields and automations configured; data migrated", days: 14 },
      { title: "Training done; 30-day support window ends", days: 30 },
    ],
  },
  "Social Media Marketing": {
    category: "SMM",
    deliveredBy: "Social Media department",
    milestones: [
      { title: "Onboarding form, brand kit and platform access received", days: 3 },
      { title: "First month's content calendar approved", days: 14 },
      { title: "First monthly report sent", days: 30 },
    ],
  },
  Website: {
    category: "WEBSITE",
    deliveredBy: "Website department",
    milestones: [
      { title: "Onboarding form in; template chosen (M13, M14)", days: 3 },
      { title: "Preview shared; 50% balance requested (M15)", days: 14 },
      { title: "Website live (M18); support starts", days: 30 },
    ],
  },
  "WhatsApp API": {
    category: "WHATSAPP",
    deliveredBy: "Software department (WhatsApp team)",
    milestones: [
      { title: "Meta Business verification started", days: 3 },
      { title: "Number connected; first templates approved", days: 14 },
      { title: "First campaign or automation live", days: 30 },
    ],
  },
};

export function handoverPlan(product: string | null): HandoverPlan | null {
  return isLeadProduct(product) ? HANDOVER_PLANS[product] : null;
}

/** The handover task is due this many days after the lead is handed over (blueprint: within 24 hours). */
export const HANDOVER_TASK_DAYS = 1;

/** The client record's name: the lead's company when it has one, otherwise the person. */
export function handoverClientName(lead: { name: string; company: string | null }): string {
  return lead.company?.trim() || lead.name.trim();
}

export function handoverProjectName(lead: { name: string; company: string | null }, product: string): string {
  return `${handoverClientName(lead)} — ${product}`;
}

export function handoverTaskTitle(lead: { name: string; company: string | null }): string {
  return `Hand over ${handoverClientName(lead)}: welcome and kickoff`;
}

/** The handover task's checklist, from the blueprint's "Becoming a client" steps that are left once the records exist. */
export function handoverTaskDescription(
  lead: { name: string; company: string | null; phone: string | null; email: string | null },
  product: string,
  salesperson: string | null
): string {
  const contact = [lead.name, lead.phone, lead.email].filter(Boolean).join(" · ");
  return [
    `${product} for ${handoverClientName(lead)}, won by ${salesperson ?? "the sales team"}.`,
    `Contact: ${contact}`,
    "",
    "Within 24 hours:",
    "- Check the welcome WhatsApp and email went out (the lead's activity shows it); send them by hand if not.",
    "- Open a WhatsApp group with the client, the salesperson and you (Website SOP message M12).",
    "- Book the kickoff meeting within 3 working days.",
    "",
    "Later:",
    "- Day 30: check in, then ask for a testimonial, a Google review and a referral (M19).",
    "- Set the renewal date on the client record so renewal reminders go out.",
  ].join("\n");
}

/** A date `days` days after `from`, for milestone and task due dates. */
export function daysFrom(from: Date, days: number): Date {
  return new Date(from.getTime() + days * 24 * 60 * 60 * 1000);
}
