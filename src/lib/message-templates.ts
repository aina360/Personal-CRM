/**
 * Client messages from the Website Department SOP (M01–M21), plus the pure
 * helpers that fill them in and hand them to WhatsApp. No server imports, so
 * the Send message dialog can use these too.
 *
 * The wording below is the SOP's own. An Admin's edits are stored in
 * ClientMessageTemplate and laid over these defaults (see mergeTemplates).
 */

export interface MessageTemplate {
  code: string;
  stage: string;
  title: string;
  /** Email only — WhatsApp has no subject line. */
  subject: string;
  body: string;
}

const SIGN_OFF = "Warm regards,\n[Your name]\nAina Tech Services LLP";

function template(code: string, stage: string, title: string, subject: string, ...paragraphs: string[]): MessageTemplate {
  return { code, stage, title, subject, body: ["Dear [Name],", ...paragraphs, SIGN_OFF].join("\n\n") };
}

export const DEFAULT_MESSAGE_TEMPLATES: MessageTemplate[] = [
  template(
    "M01",
    "Intro message",
    "First contact",
    "SEBI-compliant websites for mutual fund distributors",
    "Greetings from Aina Tech Services LLP.\nWe design SEBI-compliant websites exclusively for mutual fund distributors, complete with free business email accounts, lead enquiry management and premium financial calculators.",
    "I would welcome a brief conversation about how we can strengthen your firm's digital presence. Kindly let me know a time that suits you."
  ),
  template(
    "M02",
    "Qualification call",
    "After call: interested",
    "Thank you for your time today",
    "Thank you for your time today. It was a pleasure learning about [Firm name].",
    "As discussed, we will design a SEBI-compliant website for your practice, including business email accounts, lead enquiry management and financial calculators.",
    "I will share our detailed proposal with you by [time]."
  ),
  template(
    "M03",
    "Qualification call",
    "Missed call",
    "I tried to reach you today",
    "I tried to reach you today regarding a SEBI-compliant website for your mutual fund distribution practice.",
    "Kindly let me know a convenient time, and I will call you back."
  ),
  template(
    "M04",
    "Qualification call",
    "After call: needs time",
    "Thank you for speaking with me",
    "Thank you for speaking with me today. Please take the time you need to consider our offer.",
    "I will reconnect with you on [date] at [time]. Should another time be more convenient, please let me know."
  ),
  template(
    "M05",
    "Proposal",
    "Sending the proposal",
    "Website proposal for [Firm name]",
    "Further to our conversation, please find attached our proposal for the [Firm name] website. It sets out the scope, the delivery timeline and the one-time fee of ₹35,000 plus applicable taxes.",
    "I would be glad to clarify any point. I will follow up with you tomorrow."
  ),
  template(
    "M06",
    "Follow-up",
    "Follow-up with our work",
    "A website we recently delivered",
    "I hope you are well. For your reference, here is a website our team recently delivered for a mutual fund distributor: [portfolio link]",
    "I would be happy to discuss which features would suit your practice best."
  ),
  template(
    "M07",
    "Follow-up",
    "Final follow-up",
    "Following up on our website proposal",
    "I am following up on the website proposal we shared on [date]. Kindly let me know if you would like to proceed, or if you would prefer that I reconnect next month.",
    "We remain at your service either way."
  ),
  template(
    "M08",
    "Onboarding form",
    "Onboarding form",
    "Welcome — your onboarding form",
    "Thank you for choosing Aina Tech Services LLP. We are delighted to begin working with you.",
    "To get started, kindly complete our onboarding form:\nhttps://ainacrm.ainatech.in/f/ccdc2e48879d",
    "It takes about five minutes and helps us keep your project on schedule."
  ),
  template(
    "M09",
    "Onboarding form",
    "Pending details reminder",
    "Pending details for your website",
    "This is a gentle reminder that we are awaiting [pending items] to proceed with your website.",
    "Kindly share them at your earliest convenience so that we can keep your project on schedule."
  ),
  template(
    "M10",
    "Deal closed and 50% advance",
    "50% advance request",
    "50% advance to begin your website",
    "Thank you for confirming your project with us.\nTo begin work, we request the 50% advance of [amount] (total ₹35,000 plus applicable taxes).\nPayment details: [payment details]\nKindly share the payment confirmation once done."
  ),
  template(
    "M11",
    "Deal closed and 50% advance",
    "Advance received",
    "Advance payment received",
    "We acknowledge receipt of your advance payment of [amount]. Thank you.",
    "Your project is now confirmed, and we will add you to your dedicated project group shortly."
  ),
  template(
    "M12",
    "Project group",
    "Group welcome",
    "Welcome to your website project",
    "Welcome to your website project group.\n[PM] will be your main point of contact, [Designer] will lead the design, [Developer] will build the website and [Reviewer] will review compliance and SEO.\nYour website is scheduled for delivery by [delivery date]. Kindly share all files and feedback in this group."
  ),
  template(
    "M13",
    "Template selection",
    "Template selection",
    "Design options for your website",
    "Please find a selection of design options for your website: [template links]\nKindly let us know your preferred option, along with any changes you would like to colours, sections or content."
  ),
  template(
    "M14",
    "Template selection",
    "Template confirmed",
    "Your selected website design",
    "Thank you for your selection. We have noted [template name] with the following changes: [changes].",
    'Kindly reply "Confirmed", and we will begin development.'
  ),
  template(
    "M15",
    "Preview and 50% balance",
    "Preview and 50% balance",
    "Preview of your website",
    "We are pleased to share the preview of your website: [preview link]",
    "Kindly review it on mobile and desktop and share your feedback. As agreed, we request the remaining 50% payment of [amount] to proceed with the launch. Payment details: [payment details]"
  ),
  template(
    "M16",
    "Preview and 50% balance",
    "Balance reminder",
    "Reminder: balance payment",
    "This is a gentle reminder regarding the balance payment of [amount]. Your website will go live as soon as it is received.\nKindly let us know if you require the payment details again."
  ),
  template(
    "M17",
    "Preview and 50% balance",
    "Balance received",
    "Balance payment received",
    "We acknowledge receipt of the balance payment of [amount]. Thank you.\nUpon your final approval of the design and disclosures, we will proceed with the launch."
  ),
  template(
    "M18",
    "Go-live",
    "Website live",
    "Your website is now live",
    "We are delighted to inform you that your website is now live at [domain].",
    "Your admin panel and email login details have been shared separately. You are covered by 30 days of complimentary post-launch support; kindly share any observations in this group."
  ),
  template(
    "M19",
    "Support",
    "Check-in and testimonial",
    "How is your new website?",
    "We trust your new website is serving you well. If you are satisfied with our work, we would be grateful for a brief testimonial.",
    "Your feedback helps us serve you and other distributors better."
  ),
  template(
    "M20",
    "Support",
    "Ongoing SEO offer",
    "Ongoing SEO for your website",
    "Now that your website is live, our Ongoing SEO package can help more investors find your practice. It covers 15 keywords, monthly on-page and off-page work, and weekly and monthly reports at ₹15,000 per month.",
    "May I share the details with you?"
  ),
  template(
    "M21",
    "Support",
    "Hosting renewal",
    "Your website hosting renewal",
    "Your complimentary first year of hosting ends on [date]. The renewal charge for the next year is [amount].",
    "Kindly confirm the renewal so that your website continues without interruption."
  ),
];

/** Messages whose wording says a file is attached, so an email of one must carry it. */
export const ATTACHMENT_REQUIRED_CODES = new Set(["M05"]);

/** The SOP defaults with any saved edits laid over them, in SOP order. */
export function mergeTemplates(saved: { code: string; subject: string; body: string }[]): (MessageTemplate & { edited: boolean })[] {
  const byCode = new Map(saved.map((s) => [s.code, s]));
  return DEFAULT_MESSAGE_TEMPLATES.map((t) => {
    const edit = byCode.get(t.code);
    return edit ? { ...t, subject: edit.subject, body: edit.body, edited: true } : { ...t, edited: false };
  });
}

/** Replaces each [Key] that has a value; anything without one stays visible to be filled in by hand. */
export function fillPlaceholders(text: string, values: Record<string, string | null | undefined>): string {
  return text.replace(/\[([^\]\n]+)\]/g, (whole, key: string) => values[key]?.trim() || whole);
}

/** The [placeholders] still left in a message — it must not be sent while there are any. */
export function unfilledPlaceholders(...texts: string[]): string[] {
  return [...new Set(texts.flatMap((t) => t.match(/\[[^\]\n]+\]/g) ?? []))];
}

/**
 * A phone number in the digits-only, country-code-first form WhatsApp links
 * need, assuming India for a bare 10-digit number. Null when it isn't one
 * usable number (empty, too short, or two numbers typed into one field).
 */
export function whatsappNumber(phone: string | null | undefined): string | null {
  const raw = (phone ?? "").trim();
  if (!raw || /[^\d\s()+.-]/.test(raw)) return null;
  const international = raw.startsWith("+") || raw.startsWith("00");
  let digits = raw.replace(/\D/g, "").replace(/^00/, "");
  if (!international) {
    if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
    if (digits.length === 10) digits = `91${digits}`;
  }
  return digits.length >= 11 && digits.length <= 15 ? digits : null;
}

/**
 * Opens WhatsApp with the message already typed — free, no API account; the
 * sender still presses Send. Without a number, WhatsApp asks which chat to use
 * (for the project-group messages).
 */
export function whatsappUrl(number: string | null, message: string): string {
  return `https://wa.me/${number ?? ""}?text=${encodeURIComponent(message)}`;
}

/** The message a lead most likely needs next, from its stage — only a starting selection. */
export function suggestedTemplateCode(leadStatus: string): string {
  const byStatus: Record<string, string> = {
    NEW: "M01",
    CONTACTED: "M02",
    QUALIFIED: "M05",
    PROPOSAL_SENT: "M06",
    NEGOTIATION: "M07",
    WON: "M08",
  };
  return byStatus[leadStatus] ?? "M01";
}
