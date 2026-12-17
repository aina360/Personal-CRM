/**
 * Creating WhatsApp message templates from the CRM: the shape Vartify's
 * POST /whatsapp/templates takes, the checks Meta applies (caught here so a
 * template isn't rejected for something the form could have said), and the
 * starter templates from the lead-to-client blueprint.
 *
 * No server imports: the Templates tab uses this too.
 */

export const TEMPLATE_CATEGORIES = [
  { value: "UTILITY", label: "Utility — about a request they made (cheaper)" },
  { value: "MARKETING", label: "Marketing — offers, follow-ups, news" },
] as const;

export const TEMPLATE_LANGUAGES = [
  { value: "en", label: "English" },
  { value: "en_US", label: "English (US)" },
  { value: "hi", label: "Hindi" },
  { value: "gu", label: "Gujarati" },
  { value: "mr", label: "Marathi" },
] as const;

export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number]["value"];

export interface TemplateButton {
  type: "QUICK_REPLY" | "URL";
  text: string;
  url?: string;
}

export interface TemplateDraft {
  name: string;
  language: string;
  category: TemplateCategory;
  headerText: string;
  body: string;
  /** A sample value for each {{n}}, in order — Meta won't review a template without them. */
  bodyExamples: string[];
  footer: string;
  buttons: TemplateButton[];
}

export const TEMPLATE_LIMITS = { name: 128, header: 60, body: 1024, footer: 60, buttons: 3, buttonText: 25 } as const;

/** "Welcome – Website leads!" → "welcome_website_leads": Meta allows only lowercase letters, digits and _. */
export function toTemplateName(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, TEMPLATE_LIMITS.name);
}

/** The distinct {{n}} numbers in a body, in ascending order. */
export function bodyVariables(body: string): number[] {
  const nums = new Set([...body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => Number(m[1])));
  return [...nums].sort((a, b) => a - b);
}

/**
 * What would stop this template being submitted or approved, in plain words.
 * Empty means it can go to Meta.
 */
export function templateDraftProblems(d: TemplateDraft): string[] {
  const problems: string[] = [];
  if (!d.name) problems.push("Give the template a name.");
  else if (!/^[a-z0-9_]+$/.test(d.name)) problems.push("The name can only use lowercase letters, numbers and _.");
  else if (d.name.length > TEMPLATE_LIMITS.name) problems.push(`The name can be at most ${TEMPLATE_LIMITS.name} characters.`);

  if (d.headerText.length > TEMPLATE_LIMITS.header) problems.push(`The header can be at most ${TEMPLATE_LIMITS.header} characters.`);
  if (/\{\{/.test(d.headerText)) problems.push("Blanks like {{1}} can only go in the message, not the header.");

  const body = d.body.trim();
  if (!body) problems.push("Write the message.");
  if (body.length > TEMPLATE_LIMITS.body) problems.push(`The message can be at most ${TEMPLATE_LIMITS.body} characters.`);

  const vars = bodyVariables(body);
  if (vars.some((n, i) => n !== i + 1)) problems.push("Number the blanks in order with no gaps: {{1}}, {{2}}, {{3}}…");
  if (/^\{\{\s*\d+\s*\}\}/.test(body) || /\{\{\s*\d+\s*\}\}[.!?]?$/.test(body)) {
    problems.push("Meta rejects a message that starts or ends with a blank. Add a few words before or after it.");
  }
  if (vars.some((_, i) => !d.bodyExamples[i]?.trim())) problems.push("Give a sample value for every blank, so Meta can review it.");

  if (d.footer.length > TEMPLATE_LIMITS.footer) problems.push(`The footer can be at most ${TEMPLATE_LIMITS.footer} characters.`);
  if (/\{\{/.test(d.footer)) problems.push("Blanks like {{1}} can only go in the message, not the footer.");

  if (d.buttons.length > TEMPLATE_LIMITS.buttons) problems.push(`At most ${TEMPLATE_LIMITS.buttons} buttons.`);
  d.buttons.forEach((b, i) => {
    if (!b.text.trim()) problems.push(`Button ${i + 1} needs a label.`);
    else if (b.text.length > TEMPLATE_LIMITS.buttonText) problems.push(`Button ${i + 1}'s label can be at most ${TEMPLATE_LIMITS.buttonText} characters.`);
    if (b.type === "URL" && !/^https:\/\/\S+$/.test(b.url?.trim() ?? "")) problems.push(`Button ${i + 1} needs a web address starting with https://.`);
  });
  return problems;
}

/** The message as the customer would see it, with the sample values in the blanks. */
export function previewTemplateBody(body: string, values: string[]): string {
  return body.replace(/\{\{\s*(\d+)\s*\}\}/g, (match, n: string) => values[Number(n) - 1]?.trim() || match);
}

/** The body Vartify's POST /whatsapp/templates expects. */
export function toVartifyTemplatePayload(d: TemplateDraft) {
  const vars = bodyVariables(d.body.trim());
  return {
    name: d.name,
    language: d.language,
    category: d.category,
    body: d.body.trim(),
    body_examples: vars.map((_, i) => d.bodyExamples[i]?.trim() ?? ""),
    ...(d.headerText.trim() && { header_text: d.headerText.trim() }),
    ...(d.footer.trim() && { footer: d.footer.trim() }),
    ...(d.buttons.length > 0 && {
      buttons: d.buttons.map((b) => (b.type === "URL" ? { type: b.type, text: b.text.trim(), url: b.url?.trim() } : { type: b.type, text: b.text.trim() })),
    }),
  };
}

/**
 * The templates from the lead-to-client blueprint's message library, ready to
 * submit. Utility ones stay factual (no offers), so Meta keeps them in the
 * cheaper Utility category.
 */
export const TEMPLATE_STARTERS: { stage: string; draft: TemplateDraft }[] = [
  starter("Captured", "aina_welcome", "UTILITY",
    "Hi {{1}}, thank you for your enquiry about {{2}} with Aina Tech. {{3}} from our team will call you shortly.",
    ["Ananya", "Website", "Ravi"]),
  starter("Contacted", "aina_missed_call", "UTILITY",
    "Hi {{1}}, {{2}} from Aina Tech tried to call you about your enquiry. Please reply with a good time to call you back.",
    ["Ananya", "Ravi"]),
  starter("Qualified", "aina_meeting_confirm", "UTILITY",
    "Hi {{1}}, your meeting with Aina Tech is confirmed for {{2}} at {{3}}. Join here: {{4}} See you then.",
    ["Ananya", "20 December", "11:00 am", "https://meet.google.com/abc-defg-hij"]),
  starter("Qualified", "aina_meeting_reminder", "UTILITY",
    "Hi {{1}}, a reminder that your meeting with Aina Tech starts at {{2}}. Join here: {{3}} See you soon.",
    ["Ananya", "11:00 am", "https://meet.google.com/abc-defg-hij"]),
  starter("Proposal sent", "aina_proposal_sent", "UTILITY",
    "Hi {{1}}, we have emailed your proposal for {{2}} to {{3}}. Please take a look and reply here with any questions.",
    ["Ananya", "Website", "ananya@example.com"]),
  starter("Proposal sent", "aina_follow_up", "MARKETING",
    "Hi {{1}}, just checking in on the {{2}} proposal we shared. Happy to answer any questions or walk you through it on a quick call.",
    ["Ananya", "Website"], [{ type: "QUICK_REPLY", text: "Call me" }, { type: "QUICK_REPLY", text: "Not now" }]),
  starter("Negotiation", "aina_final_follow_up", "MARKETING",
    "Hi {{1}}, we haven't heard back about {{2}}, so we will close your file for now. Reply here any time if you would like to go ahead.",
    ["Ananya", "Website"]),
  starter("Negotiation", "aina_payment_request", "UTILITY",
    "Hi {{1}}, to start work on {{2}}, the advance of Rs {{3}} is due. The invoice is in your email. Please reply here once it is paid.",
    ["Ananya", "your website", "15,000"]),
  starter("Won", "aina_welcome_client", "UTILITY",
    "Hi {{1}}, welcome to Aina Tech! To start your {{2}} work, please fill in the onboarding form: {{3}} Thank you.",
    ["Ananya", "Website", "https://ainatech.in/onboarding"]),
  starter("Client", "aina_renewal_reminder", "UTILITY",
    "Hi {{1}}, your {{2}} renews on {{3}} for Rs {{4}}. The invoice is in your email.",
    ["Ananya", "website hosting", "15 January", "4,000"]),
  starter("Lost, after 90 days", "aina_reengage", "MARKETING",
    "Hi {{1}}, it has been a while since we spoke about {{2}}. We have new work to show you. Would you like a quick call this week?",
    ["Ananya", "your website"], [{ type: "QUICK_REPLY", text: "Yes, call me" }]),
];

function starter(
  stage: string,
  name: string,
  category: TemplateCategory,
  body: string,
  bodyExamples: string[],
  buttons: TemplateButton[] = []
): { stage: string; draft: TemplateDraft } {
  return { stage, draft: { name, language: "en", category, headerText: "", body, bodyExamples, footer: "Aina Tech Services LLP", buttons } };
}

export function emptyTemplateDraft(): TemplateDraft {
  return { name: "", language: "en", category: "UTILITY", headerText: "", body: "", bodyExamples: [], footer: "", buttons: [] };
}
