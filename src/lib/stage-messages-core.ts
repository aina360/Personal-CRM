/**
 * Messages on each stage change (blueprint step 2): which stages can send
 * one, what fills a template's blanks and an email's {placeholders}, the
 * blueprint's suggested wording, and when a queued message may go out.
 *
 * No server imports: the Stage messages settings page uses this too.
 */

export const STAGE_MESSAGE_STATUSES = ["CONTACTED", "MEETING", "QUALIFIED", "PROPOSAL_SENT", "NEGOTIATION", "WON", "LOST"] as const;
export type StageMessageStatus = (typeof STAGE_MESSAGE_STATUSES)[number];

export function isStageMessageStatus(v: unknown): v is StageMessageStatus {
  return STAGE_MESSAGE_STATUSES.includes(v as StageMessageStatus);
}

/** Lead fields that can fill a template blank or an email {placeholder}. */
export const STAGE_VAR_FIELDS = [
  { key: "name", label: "Lead name" },
  { key: "firstName", label: "Lead first name" },
  { key: "company", label: "Lead firm / company" },
  { key: "product", label: "Product" },
  { key: "leadEmail", label: "Lead email address" },
  { key: "meetingDate", label: "Meeting date" },
  { key: "meetingTime", label: "Meeting time" },
  { key: "assignee", label: "Assigned person's name" },
  { key: "assigneePhone", label: "Assigned person's mobile" },
] as const;

export type StageVarField = (typeof STAGE_VAR_FIELDS)[number]["key"];

/** What fills one template blank: a lead field, or the same fixed text for every lead (a form link, say). */
export type StageVar = { field: StageVarField } | { text: string };

export function isStageVarField(v: unknown): v is StageVarField {
  return STAGE_VAR_FIELDS.some((f) => f.key === v);
}

/** Reads LeadStageMessage.whatsappVars, dropping anything malformed. */
export function parseStageVars(raw: unknown): StageVar[] {
  if (!Array.isArray(raw)) return [];
  const out: StageVar[] = [];
  for (const v of raw) {
    if (!v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    if (isStageVarField(o.field)) out.push({ field: o.field });
    else if (typeof o.text === "string") out.push({ text: o.text.slice(0, 1024) });
  }
  return out;
}

export interface StageLead {
  name: string;
  company: string | null;
  product: string | null;
  email: string | null;
  meetingDate: Date | null;
  assigneeName: string | null;
  assigneePhone: string | null;
}

const IST = "Asia/Kolkata";

/** A lead field's value, or "" when the lead doesn't have it. */
export function stageFieldValue(field: StageVarField, lead: StageLead): string {
  switch (field) {
    case "name":
      return lead.name.trim();
    case "firstName":
      return lead.name.trim().split(/\s+/)[0] ?? "";
    case "company":
      return lead.company?.trim() ?? "";
    case "product":
      return lead.product?.trim() ?? "";
    case "leadEmail":
      return lead.email?.trim() ?? "";
    case "meetingDate":
      return lead.meetingDate ? lead.meetingDate.toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: IST }) : "";
    case "meetingTime":
      return lead.meetingDate
        ? lead.meetingDate.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: IST })
        : "";
    case "assignee":
      return lead.assigneeName?.trim() ?? "";
    case "assigneePhone":
      return lead.assigneePhone?.trim() ?? "";
  }
}

/**
 * The template's blanks filled in for this lead. Vartify and Meta reject an
 * empty blank, so when one comes out empty nothing is sent, and `missing`
 * says which so the lead's activity can tell the salesperson.
 */
export function stageTemplateVars(vars: StageVar[], lead: StageLead): { values: string[] } | { missing: string } {
  const values: string[] = [];
  for (const v of vars) {
    const value = "field" in v ? stageFieldValue(v.field, lead) : v.text.trim();
    if (!value) {
      const label = "field" in v ? (STAGE_VAR_FIELDS.find((f) => f.key === v.field)?.label ?? v.field) : "Fixed text";
      return { missing: label };
    }
    values.push(value);
  }
  return { values };
}

/**
 * Replaces {placeholders} in a stage email. A field the lead lacks gets a
 * neutral stand-in so the email still reads well, and a line holding nothing
 * but placeholders that all came out empty (the mobile under the sign-off,
 * say) is dropped. Unknown {words} are left as typed, so a mistake shows
 * rather than vanishing.
 */
export function fillStageEmail(text: string, lead: StageLead): string {
  const fallback: Partial<Record<StageVarField, string>> = {
    product: "our services",
    assignee: "our team",
    meetingDate: "the agreed date",
    meetingTime: "the agreed time",
  };
  const fill = (line: string) =>
    line.replace(/\{(\w+)\}/g, (match, key: string) => (isStageVarField(key) ? stageFieldValue(key, lead) || (fallback[key] ?? "") : match));
  return text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .flatMap((line) => {
      const filled = fill(line);
      return /^\s*(\{\w+\}\s*)+$/.test(line) && !filled.trim() ? [] : [filled];
    })
    .join("\n");
}

/** Minutes to wait after a stage change, so a lead moved by mistake can be moved back before anything is sent. */
export const STAGE_MESSAGE_DELAY_MINUTES = 2;
/** Messages go out between these hours, IST (blueprint: 10 am to 7 pm). */
export const SEND_WINDOW = { startHour: 10, endHour: 19 } as const;

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * When a message queued now may go out: after the short delay, and moved to
 * 10 am IST when that falls in the evening or night.
 */
export function stageMessageDueAt(now: Date): Date {
  const due = new Date(now.getTime() + STAGE_MESSAGE_DELAY_MINUTES * 60_000);
  const ist = new Date(due.getTime() + IST_OFFSET_MS); // its UTC fields read as IST wall-clock time
  const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  if (minutes >= SEND_WINDOW.startHour * 60 && minutes < SEND_WINDOW.endHour * 60) return due;
  const startIst = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), SEND_WINDOW.startHour));
  if (minutes >= SEND_WINDOW.endHour * 60) startIst.setUTCDate(startIst.getUTCDate() + 1);
  return new Date(startIst.getTime() - IST_OFFSET_MS);
}

/** The notice shown after a stage change queued a message: when it goes, and how to stop it. */
export function stageMessageNotice(dueAtIso: string, now = new Date()): string {
  const due = new Date(dueAtIso);
  const undo = "Move the lead back before then to cancel it.";
  if (due.getTime() - now.getTime() <= (STAGE_MESSAGE_DELAY_MINUTES + 1) * 60_000) {
    return `The WhatsApp/email for this stage goes out in ${STAGE_MESSAGE_DELAY_MINUTES} minutes. ${undo}`;
  }
  const when = due.toLocaleString("en-IN", { weekday: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: IST });
  return `The WhatsApp/email for this stage goes out at ${when} (messages are only sent 10 am to 7 pm). ${undo}`;
}

export interface StageMessageDefaults {
  label: string;
  /** When in the pipeline this stage is reached, for the settings page. */
  hint: string;
  /** The message-library template for this stage, if it has one that fits an automatic send. */
  template: string | null;
  vars: StageVar[];
  email: { subject: string; body: string };
}

const SIGN_OFF = ["", "Warm regards,", "{assignee}", "{assigneePhone}", "Aina Tech Services LLP"];

/** The blueprint's message for each stage, offered as a starting point on the settings page. */
export const STAGE_MESSAGE_DEFAULTS: Record<StageMessageStatus, StageMessageDefaults> = {
  CONTACTED: {
    label: "Contacted",
    hint: "First conversation done. The blueprint sends nothing automatic here; the missed-call template is sent by hand.",
    template: null,
    vars: [],
    email: { subject: "", body: "" },
  },
  MEETING: {
    label: "Meeting (Social Media)",
    hint: "Social Media's own stage: a meeting is booked. Set the meeting date on the lead first.",
    template: "aina_meeting_confirm",
    vars: [{ field: "firstName" }, { field: "meetingDate" }, { field: "meetingTime" }, { text: "" }],
    email: {
      subject: "Your meeting with Aina Tech on {meetingDate}",
      body: ["Hi {firstName},", "", "Your meeting with Aina Tech is confirmed for {meetingDate} at {meetingTime}.", "", "Reply to this email if you need to change the time.", ...SIGN_OFF].join("\n"),
    },
  },
  QUALIFIED: {
    label: "Qualified",
    hint: "Good fit; a demo or meeting is booked. Set the meeting date on the lead first.",
    template: "aina_meeting_confirm",
    vars: [{ field: "firstName" }, { field: "meetingDate" }, { field: "meetingTime" }, { text: "" }],
    email: {
      subject: "{product} demo with Aina Tech on {meetingDate}",
      body: [
        "Hi {firstName},",
        "",
        "Thank you for your time. Your {product} demo with Aina Tech is booked for {meetingDate} at {meetingTime}.",
        "",
        "Reply to this email if you need to change the time.",
        ...SIGN_OFF,
      ].join("\n"),
    },
  },
  PROPOSAL_SENT: {
    label: "Proposal sent",
    hint: "The quotation has been emailed. WhatsApp points them to it.",
    template: "aina_proposal_sent",
    vars: [{ field: "firstName" }, { field: "product" }, { field: "leadEmail" }],
    email: {
      subject: "{product} proposal for {name}",
      body: [
        "Hi {firstName},",
        "",
        "Thank you for considering Aina Tech for {product}. Our proposal and quotation are with this email or on their way from our Quotations team.",
        "",
        "Next step: reply with any changes, or a yes, and we will raise the advance invoice.",
        ...SIGN_OFF,
      ].join("\n"),
    },
  },
  NEGOTIATION: {
    label: "Negotiation",
    hint: "Scope or price is being discussed. The payment request needs an amount, so it is sent by hand.",
    template: null,
    vars: [],
    email: { subject: "", body: "" },
  },
  WON: {
    label: "Won",
    hint: "Advance received. Welcome them and send the onboarding form link (type it as fixed text).",
    template: "aina_welcome_client",
    vars: [{ field: "firstName" }, { field: "product" }, { text: "" }],
    email: {
      subject: "Welcome to Aina Tech, {firstName}",
      body: [
        "Hi {firstName},",
        "",
        "Welcome to Aina Tech, and thank you for choosing us for {product}.",
        "",
        "Next step: please fill in the onboarding form so our delivery team can start. We will set up the kickoff meeting within 3 working days.",
        ...SIGN_OFF,
      ].join("\n"),
    },
  },
  LOST: {
    label: "Lost",
    hint: "Not going ahead. The blueprint re-engages after 90 days rather than messaging now.",
    template: null,
    vars: [],
    email: { subject: "", body: "" },
  },
};
