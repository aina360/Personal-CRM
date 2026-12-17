/**
 * The welcome email's wording and the pure helpers that fill it in. No server
 * imports, so the Email Settings page can show the same placeholders.
 */

export const WELCOME_EMAIL_PLACEHOLDERS = [
  { key: "name", label: "Lead's full name" },
  { key: "firstName", label: "Lead's first name" },
  { key: "company", label: "Company (blank if none)" },
  { key: "product", label: "Product (\"our services\" if none)" },
  { key: "assignee", label: "Assigned person (\"our team\" if none)" },
] as const;

export const DEFAULT_WELCOME_EMAIL = {
  subject: "Thank you for contacting Aina Tech about {product}",
  body: [
    "Hi {firstName},",
    "",
    "Thank you for your enquiry about {product}. {assignee} from our team will call you shortly to understand what you need.",
    "",
    "If you have any questions before then, just reply to this email.",
    "",
    "Warm regards,",
    "{assignee}",
    "Aina Tech Services LLP",
  ].join("\n"),
};

export interface WelcomeEmailLead {
  name: string;
  company: string | null;
  product: string | null;
}

/**
 * Replaces {name}, {firstName}, {company}, {product} and {assignee}. Fields a
 * lead may lack get a neutral stand-in, so the email never reads "about ." —
 * except company, which simply comes out blank. Unknown {words} are left as
 * typed, so a mistake shows in the sent email rather than vanishing.
 */
export function fillWelcomeEmail(text: string, lead: WelcomeEmailLead, assigneeName: string | null): string {
  const values: Record<string, string> = {
    name: lead.name.trim(),
    firstName: lead.name.trim().split(/\s+/)[0] ?? "",
    company: lead.company?.trim() ?? "",
    product: lead.product?.trim() || "our services",
    assignee: assigneeName?.trim() || "our team",
  };
  return text.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? values[key] : match));
}

/** Escapes text for HTML and turns blank-line-separated paragraphs into <p>s, single newlines into <br>s. */
export function welcomeEmailBodyHtml(text: string): string {
  const escape = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((para) => para.trim())
    .filter(Boolean)
    .map((para) => `<p style="margin:0 0 12px;color:#333;line-height:1.5;">${escape(para).replace(/\n/g, "<br>")}</p>`)
    .join("");
}
