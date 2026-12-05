import { isFieldVisible } from "@/lib/form-fields";

/**
 * Turning a form response into a Lead, as pure logic: the browser uses it to
 * pre-fill "Convert to Lead", and form-lead-store.ts uses it for forms that
 * add responses to Leads on their own.
 */

export interface LeadDraft {
  name: string;
  company: string;
  email: string;
  phone: string;
}

export interface AnsweredField {
  type: string;
  label: string;
  value: string;
}

/** Never copied into a lead: a team list isn't the sender's own details, and a password isn't for sharing. */
const NOT_LEAD_DETAILS = new Set(["PEOPLE", "PASSWORD", "FILE_SINGLE", "FILE_MULTI", "SECTION_HEADING", "PAGE_BREAK"]);

/** Best-effort guess at name/company/email/phone from a response's answers. */
export function guessLeadDraft(all: AnsweredField[]): LeadDraft {
  const answers = all.filter((a) => !NOT_LEAD_DETAILS.has(a.type) && a.value);
  const byType = (type: string) => answers.find((a) => a.type === type)?.value ?? "";
  const isCompanyLabel = (label: string) => /company|firm/i.test(label);
  const named = answers.find((a) => /name/i.test(a.label) && !isCompanyLabel(a.label));
  return {
    name: named?.value || answers.find((a) => a.type === "SHORT_TEXT" && !isCompanyLabel(a.label))?.value || "",
    company: answers.find((a) => isCompanyLabel(a.label))?.value ?? "",
    email: byType("EMAIL"),
    phone: byType("PHONE"),
  };
}

export interface AutoLeadRule {
  autoLead: boolean;
  autoLeadFieldId: string | null;
  autoLeadOperator: string | null;
  autoLeadValue: string | null;
}

/**
 * Whether a response should become a Lead. A rule that points at a question
 * which has since been deleted matches nothing, rather than suddenly letting
 * every response through.
 */
export function autoLeadMatches(rule: AutoLeadRule, fieldIds: string[], answers: Record<string, string | undefined>): boolean {
  if (!rule.autoLead) return false;
  if (!rule.autoLeadFieldId) return true;
  if (!fieldIds.includes(rule.autoLeadFieldId)) return false;
  return isFieldVisible(
    {
      conditionFieldId: rule.autoLeadFieldId,
      conditionOperator: rule.autoLeadOperator ?? "is_filled",
      conditionValue: rule.autoLeadValue,
    },
    answers
  );
}

/** The last ten digits, so "+91 98765 43210" and "9876543210" count as one number. Null when too short to compare. */
export function phoneKey(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 7 ? digits.slice(-10) : null;
}

/** Everything the person typed, kept on the lead as a note. */
export function leadNoteFromAnswers(formTitle: string, all: AnsweredField[]): string {
  const lines = all
    .filter((a) => !NOT_LEAD_DETAILS.has(a.type) && a.value)
    .map((a) => `${a.label}: ${a.type === "CHECKBOX" ? a.value.split("|").join(", ") : a.value}`);
  return [`Added automatically from the form "${formTitle}"`, ...lines].join("\n");
}
