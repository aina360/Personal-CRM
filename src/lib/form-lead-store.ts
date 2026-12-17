import { db } from "@/lib/db";
import { after } from "next/server";
import { broadcastLeadChange } from "@/lib/leads";
import { sendWelcomeWhatsApp } from "@/lib/whatsapp-leads";
import { autoLeadMatches, guessLeadDraft, leadNoteFromAnswers, phoneKey, type AutoLeadRule } from "@/lib/form-lead";

interface SourceForm extends AutoLeadRule {
  title: string;
  createdById: string;
  departmentId: string | null;
  fields: { id: string; type: string; label: string }[];
}

/** Lead's text columns are VARCHAR(191), while a form answer can be far longer. */
const clip = (value: string) => value.slice(0, 191);

/** A live lead in the same department with the same email or mobile number. */
async function findSameLead(departmentId: string | null, email: string, phone: string) {
  const key = phoneKey(phone);
  const or = [...(email ? [{ email }] : []), ...(key ? [{ phone: { endsWith: key.slice(-4) } }] : [])];
  if (or.length === 0) return null;
  const candidates = await db.lead.findMany({
    where: { deletedAt: null, departmentId, OR: or },
    orderBy: { createdAt: "desc" },
  });
  return (
    candidates.find((l) => !!email && l.email?.toLowerCase() === email.toLowerCase()) ??
    candidates.find((l) => !!key && phoneKey(l.phone) === key) ??
    null
  );
}

/**
 * Adds one new response to Leads, if its form asks for that. Someone who
 * already has a lead (the website sends one enquiry to two forms, and people
 * write twice) gets the answers added to it as a note, not a second lead.
 * The lead belongs to the form's department and is recorded under whoever
 * created the form, since the visitor has no account.
 */
export async function addSubmissionToLeads(form: SourceForm, submissionId: string, answers: Record<string, string>) {
  if (!autoLeadMatches(form, form.fields.map((f) => f.id), answers)) return;

  const answered = form.fields.map((f) => ({ type: f.type, label: f.label, value: answers[f.id] ?? "" }));
  const draft = guessLeadDraft(answered);
  const name = draft.name || draft.email || draft.phone;
  if (!name) return;

  const existing = await findSameLead(form.departmentId, draft.email, draft.phone);
  const note = { authorId: form.createdById, body: leadNoteFromAnswers(form.title, answered) };

  const lead = existing
    ? await db.lead.update({
        where: { id: existing.id },
        // Fill in what the lead was missing; never overwrite what the team has.
        data: {
          company: existing.company || clip(draft.company) || null,
          email: existing.email || clip(draft.email) || null,
          phone: existing.phone || clip(draft.phone) || null,
          updatedAt: new Date(),
          notes: { create: note },
        },
      })
    : await db.lead.create({
        data: {
          name: clip(name),
          company: clip(draft.company) || null,
          email: clip(draft.email) || null,
          phone: clip(draft.phone) || null,
          source: clip(`Form: ${form.title}`),
          leadArriveDate: new Date(),
          departmentId: form.departmentId,
          createdById: form.createdById,
          notes: { create: note },
          activities: { create: { actorId: form.createdById, action: "created" } },
        },
      });

  await db.formSubmission.update({ where: { id: submissionId }, data: { convertedLeadId: lead.id } });
  broadcastLeadChange(existing ? "lead_updated" : "lead_created", lead);
  // Only a brand-new lead gets the WhatsApp welcome; a repeat enquiry was already welcomed.
  if (!existing) after(() => sendWelcomeWhatsApp(lead.id));
}
