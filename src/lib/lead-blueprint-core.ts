/**
 * Lead Blueprint, like Zoho CRM's: each product has a journey — its stages
 * and the transitions a lead may take between them — and each transition
 * says who may make the move (Before) and what must be filled in while making
 * it (During: fields, a note, a checklist). What happens after a move is the
 * existing automation: stage messages, and the Won handover.
 *
 * No server imports: the Blueprint designer and the transition dialog use
 * this too.
 */

import { LEAD_PRODUCTS, isLeadProduct, type LeadProduct } from "@/lib/lead-products";

export type BlueprintStatus = "NEW" | "CONTACTED" | "MEETING" | "QUALIFIED" | "PROPOSAL_SENT" | "NEGOTIATION" | "WON" | "LOST";

/** Who may make a move. Admins always may. */
export type TransitionWho = "ANYONE" | "OWNER" | "DEPT_ADMIN" | "ADMIN";

export const TRANSITION_WHO: { value: TransitionWho; label: string }[] = [
  { value: "ANYONE", label: "Anyone who can edit the lead" },
  { value: "OWNER", label: "The lead's assigned person" },
  { value: "DEPT_ADMIN", label: "Department admins" },
  { value: "ADMIN", label: "Admins only" },
];

/** Lead fields a transition can require. */
export const TRANSITION_FIELDS = [
  { key: "product", label: "Product" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "company", label: "Firm / company" },
  { key: "meetingDate", label: "Meeting date" },
  { key: "assignedToId", label: "Assigned person" },
  { key: "lostReason", label: "Lost reason" },
] as const;
export type TransitionField = (typeof TRANSITION_FIELDS)[number]["key"];

export const LOST_REASONS = [
  { value: "PRICE", label: "Price" },
  { value: "TIMING", label: "Timing" },
  { value: "COMPETITOR", label: "Chose a competitor" },
  { value: "NO_RESPONSE", label: "No response" },
  { value: "NOT_A_FIT", label: "Not a fit" },
] as const;
export type LostReason = (typeof LOST_REASONS)[number]["value"];

export interface Transition {
  id: string;
  /** The button's label, e.g. "Send proposal". */
  name: string;
  from: BlueprintStatus;
  to: BlueprintStatus;
  who: TransitionWho;
  fields: TransitionField[];
  noteRequired: boolean;
  /** The question the note answers, e.g. "What did they need?". */
  notePrompt: string;
  checklist: string[];
}

/** A journey's key: a product, or "default" for leads without one. */
export type BlueprintKey = LeadProduct | "default";
export const BLUEPRINT_KEYS: BlueprintKey[] = ["default", ...LEAD_PRODUCTS];

export function blueprintKeyFor(product: string | null | undefined): BlueprintKey {
  return isLeadProduct(product) ? product : "default";
}

const STATUS_LABEL: Record<BlueprintStatus, string> = {
  NEW: "New",
  CONTACTED: "Contacted",
  MEETING: "Meeting",
  QUALIFIED: "Qualified",
  PROPOSAL_SENT: "Proposal sent",
  NEGOTIATION: "Negotiation",
  WON: "Won",
  LOST: "Lost",
};
const SOCIAL_LABEL: Partial<Record<BlueprintStatus, string>> = {
  NEW: "Lead Inquiry",
  CONTACTED: "Calling",
  QUALIFIED: "Plan Discussion",
  WON: "Approval",
};

/** The stages a journey runs through, in order: Social Media's own pipeline for its product, the company one otherwise. */
export function blueprintStages(key: BlueprintKey): { value: BlueprintStatus; label: string }[] {
  if (key === "Social Media Marketing") {
    return (["NEW", "CONTACTED", "MEETING", "QUALIFIED", "WON"] as const).map((s) => ({ value: s, label: SOCIAL_LABEL[s] ?? STATUS_LABEL[s] }));
  }
  return (["NEW", "CONTACTED", "QUALIFIED", "PROPOSAL_SENT", "NEGOTIATION", "WON", "LOST"] as const).map((s) => ({ value: s, label: STATUS_LABEL[s] }));
}

export function stageLabel(key: BlueprintKey, status: string): string {
  return blueprintStages(key).find((s) => s.value === status)?.label ?? STATUS_LABEL[status as BlueprintStatus] ?? status;
}

/** From the blueprint's product flows: what qualifies a lead, and what closes the deal. */
const PRODUCT_CHECKS: Record<BlueprintKey, { qualify: string; demo: string; closes: string }> = {
  default: { qualify: "Need, budget, decision-maker and timeline are known", demo: "Demo or meeting booked", closes: "Advance received" },
  "Aina CRM": {
    qualify: "Team size, departments, current tool and modules needed are known",
    demo: "30-minute live demo booked on a demo workspace",
    closes: "First month or year plus the setup fee received",
  },
  "Zoho CRM": {
    qualify: "Zoho edition, number of users, current process and integrations are known",
    demo: "Discovery call booked; Zoho trial to be set up",
    closes: "50% of the implementation fee received",
  },
  "Social Media Marketing": {
    qualify: "Business type, platforms, goals and monthly ad budget are known",
    demo: "Plan discussion booked with a sample content calendar",
    closes: "First month's retainer received",
  },
  Website: {
    qualify: "Pages, domain and hosting, content readiness, template or custom are known",
    demo: "Call booked to show sample sites",
    closes: "50% advance received (SOP message M10)",
  },
  "WhatsApp API": {
    qualify: "Monthly volume, use, Meta Business verification and the number are known",
    demo: "Vartify demo booked with one sample template",
    closes: "Setup fee plus first month received",
  },
};

function t(
  id: string,
  name: string,
  from: BlueprintStatus,
  to: BlueprintStatus,
  opts: Partial<Omit<Transition, "id" | "name" | "from" | "to">> = {}
): Transition {
  return { id, name, from, to, who: "ANYONE", fields: [], noteRequired: false, notePrompt: "", checklist: [], ...opts };
}

const LOST_OPTS = { fields: ["lostReason"] as TransitionField[], noteRequired: true, notePrompt: "What happened?" };

/**
 * The suggested journey for a product, from the lead-to-client blueprint:
 * each stage moves on only when its exit test is met, Lost needs a reason,
 * and Negotiation and the win are signed off by a department admin.
 */
export function suggestedTransitions(key: BlueprintKey): Transition[] {
  const c = PRODUCT_CHECKS[key];
  if (key === "Social Media Marketing") {
    return [
      t("calling", "Start calling", "NEW", "CONTACTED", { fields: ["phone"], checklist: ["Spoke or chatted with the lead"] }),
      t("meeting", "Book the meeting", "CONTACTED", "MEETING", { fields: ["meetingDate"], checklist: [c.qualify] }),
      t("plan", "Discuss the plan", "MEETING", "QUALIFIED", { noteRequired: true, notePrompt: "What plan did you discuss?", checklist: [c.demo] }),
      t("approval", "Approved", "QUALIFIED", "WON", { checklist: [c.closes] }),
      t("back-to-calling", "Back to calling", "MEETING", "CONTACTED", { noteRequired: true, notePrompt: "Why is the meeting off?" }),
    ];
  }
  return [
    t("contacted", "Connected", "NEW", "CONTACTED", { noteRequired: true, notePrompt: "What did they need?", checklist: ["Spoke or chatted with the lead"] }),
    t("new-lost", "Not reachable", "NEW", "LOST", LOST_OPTS),
    t("qualified", "Qualify and book a demo", "CONTACTED", "QUALIFIED", { fields: ["product", "meetingDate"], checklist: [c.qualify, c.demo] }),
    t("contacted-lost", "Not a fit", "CONTACTED", "LOST", LOST_OPTS),
    t("proposal", "Send proposal", "QUALIFIED", "PROPOSAL_SENT", {
      fields: ["product", "email"],
      checklist: ["Demo or meeting held", "Quotation sent from the Quotations module"],
    }),
    t("qualified-lost", "Lost after the demo", "QUALIFIED", "LOST", LOST_OPTS),
    t("negotiation", "Negotiate", "PROPOSAL_SENT", "NEGOTIATION", { noteRequired: true, notePrompt: "What do they want changed?" }),
    t("proposal-won", "Accepted as quoted", "PROPOSAL_SENT", "WON", { who: "DEPT_ADMIN", checklist: ["Quotation approved", c.closes] }),
    t("proposal-lost", "Proposal declined", "PROPOSAL_SENT", "LOST", LOST_OPTS),
    t("won", "Close the deal", "NEGOTIATION", "WON", { who: "DEPT_ADMIN", checklist: ["Quotation approved", "Advance invoice raised", c.closes] }),
    t("negotiation-lost", "Lost in negotiation", "NEGOTIATION", "LOST", LOST_OPTS),
    t("reengage", "Re-engage", "LOST", "CONTACTED", { who: "OWNER", noteRequired: true, notePrompt: "Why is it worth another try?" }),
  ];
}

export interface Journey {
  key: BlueprintKey;
  enabled: boolean;
  transitions: Transition[];
}

/** Reads a saved journey's transitions, keeping only well-formed ones on this journey's stages. */
export function parseTransitions(raw: unknown, key: BlueprintKey): Transition[] {
  if (!Array.isArray(raw)) return [];
  const stages = new Set(blueprintStages(key).map((s) => s.value));
  const fields = new Set<string>(TRANSITION_FIELDS.map((f) => f.key));
  const whos = new Set<string>(TRANSITION_WHO.map((w) => w.value));
  const out: Transition[] = [];
  for (const v of raw) {
    if (!v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    if (typeof o.id !== "string" || typeof o.name !== "string") continue;
    if (!stages.has(o.from as BlueprintStatus) || !stages.has(o.to as BlueprintStatus) || o.from === o.to) continue;
    out.push({
      id: o.id,
      name: o.name.slice(0, 60),
      from: o.from as BlueprintStatus,
      to: o.to as BlueprintStatus,
      who: whos.has(o.who as string) ? (o.who as TransitionWho) : "ANYONE",
      fields: Array.isArray(o.fields) ? (o.fields.filter((f) => fields.has(f as string)) as TransitionField[]) : [],
      noteRequired: o.noteRequired === true,
      notePrompt: typeof o.notePrompt === "string" ? o.notePrompt.slice(0, 120) : "",
      checklist: Array.isArray(o.checklist) ? o.checklist.filter((c): c is string => typeof c === "string" && !!c.trim()).map((c) => c.slice(0, 200)) : [],
    });
  }
  return out;
}

/** Problems that would stop a journey being saved: blank names, the same move twice, a stage nothing leads to. */
export function journeyProblems(key: BlueprintKey, transitions: Transition[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const tr of transitions) {
    if (!tr.name.trim()) problems.push(`Name the move from ${stageLabel(key, tr.from)} to ${stageLabel(key, tr.to)}.`);
    const pair = `${tr.from}>${tr.to}`;
    if (seen.has(pair)) problems.push(`There are two moves from ${stageLabel(key, tr.from)} to ${stageLabel(key, tr.to)}. Keep one.`);
    seen.add(pair);
  }
  for (const stage of blueprintStages(key)) {
    if (stage.value === "NEW") continue;
    if (!transitions.some((tr) => tr.to === stage.value)) problems.push(`Nothing leads to ${stage.label}, so no lead could reach it.`);
  }
  return problems;
}

export interface MoverContext {
  userId: string;
  isAdmin: boolean;
  isDepartmentAdmin: boolean;
  /** The mover's own department, for department admins. */
  departmentId: string | null;
}

/** Whether this person may make this move on this lead. */
export function canMake(tr: Transition, mover: MoverContext, lead: { assignedToId: string | null; departmentId: string | null }): boolean {
  if (mover.isAdmin) return true;
  switch (tr.who) {
    case "ANYONE":
      return true;
    case "OWNER":
      return lead.assignedToId === mover.userId || (mover.isDepartmentAdmin && mover.departmentId === lead.departmentId);
    case "DEPT_ADMIN":
      return mover.isDepartmentAdmin && (!lead.departmentId || mover.departmentId === lead.departmentId);
    case "ADMIN":
      return false;
  }
}

export interface BlueprintLeadValues {
  product: string | null;
  email: string | null;
  phone: string | null;
  company: string | null;
  meetingDate: string | Date | null;
  assignedToId: string | null;
  lostReason: string | null;
}

/** What is still missing to make this move: required fields left empty, the note, unticked checklist items. */
export function transitionMissing(
  tr: Transition,
  values: BlueprintLeadValues,
  during: { note?: string | null; checked?: string[] }
): string[] {
  const missing: string[] = [];
  for (const f of tr.fields) {
    const v = values[f];
    if (v === null || v === undefined || (typeof v === "string" && !v.trim())) {
      missing.push(TRANSITION_FIELDS.find((x) => x.key === f)?.label ?? f);
    }
  }
  if (tr.noteRequired && !during.note?.trim()) missing.push(tr.notePrompt || "A note");
  const checked = new Set(during.checked ?? []);
  for (const item of tr.checklist) if (!checked.has(item)) missing.push(item);
  return missing;
}

export function lostReasonLabel(reason: string | null | undefined): string | null {
  return LOST_REASONS.find((r) => r.value === reason)?.label ?? null;
}
