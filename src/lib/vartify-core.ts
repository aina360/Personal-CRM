import crypto from "node:crypto";
import { whatsappNumber } from "@/lib/message-templates";
import { isLeadProduct, type LeadProduct } from "@/lib/lead-products";

/**
 * Pure pieces of the Vartify (vartify.in) WhatsApp integration — no database,
 * no network — kept apart from vartify.ts so they can be unit-tested without
 * a Prisma client. Server-only all the same (node:crypto): the settings page
 * gets WELCOME_VAR_FIELDS from its API instead of importing this.
 *
 * API reference: Vartify-API-Reference.pdf (REST v1), plus Vartify support's
 * December 2026 notes on webhooks and conversation history.
 */

export const VARTIFY_DEFAULT_BASE_URL = "https://vartify.in/api/v1";

/** Vartify signs each webhook with a fresh timestamp; anything older than this is a replay. */
export const WEBHOOK_TOLERANCE_SECONDS = 300;

/**
 * Vartify wants E.164 with the leading "+" (^\+[1-9]\d{6,14}$). Reuses the
 * same parsing the wa.me links already use, so a number that opens in
 * WhatsApp from the lead also sends through the API — a bare 10-digit number
 * is taken as Indian.
 */
export function toE164(phone: string | null | undefined): string | null {
  const digits = whatsappNumber(phone);
  return digits ? `+${digits}` : null;
}

/**
 * Checks `X-Webhook-Signature: t=<unix>,v1=<hex hmac>` — HMAC-SHA256 over
 * `<t>.<raw body>` with the endpoint's secret — in constant time, and rejects
 * a timestamp more than five minutes from now.
 */
export function verifyVartifySignature(
  rawBody: string,
  header: string | null | undefined,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000)
): boolean {
  if (!header || !secret) return false;
  const parts = new Map<string, string>();
  for (const piece of header.split(",")) {
    const eq = piece.indexOf("=");
    if (eq > 0) parts.set(piece.slice(0, eq).trim(), piece.slice(eq + 1).trim());
  }
  const t = parts.get("t");
  const v1 = parts.get("v1");
  if (!t || !v1 || !/^\d+$/.test(t) || !/^[0-9a-f]+$/i.test(v1)) return false;
  if (Math.abs(nowSeconds - Number(t)) > WEBHOOK_TOLERANCE_SECONDS) return false;

  const expected = crypto.createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(v1, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * The CRM connects to Aina Tech's own Vartify workspace only — never another
 * Vartify customer's. A token is accepted only when GET /me says it belongs to
 * VARTIFY_ACCOUNT_EMAIL, or, when that isn't set, to an @ainatech.in user.
 */
export const VARTIFY_ALLOWED_DOMAIN = "ainatech.in";

export function isAllowedVartifyAccount(email: string | null | undefined, requiredEmail?: string | null): boolean {
  const e = (email ?? "").trim().toLowerCase();
  if (!e) return false;
  const required = (requiredEmail ?? "").trim().toLowerCase();
  if (required) return e === required;
  return e.endsWith(`@${VARTIFY_ALLOWED_DOMAIN}`);
}

/** Turns a Vartify error response into one line a person can act on. */
export function describeVartifyError(status: number, body: unknown): string {
  const data = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  if (status === 401) return "Vartify didn't accept the API token. Create a new one in Vartify → Settings → API Tokens.";
  if (status === 403) return "The Vartify token is missing a permission. It needs contacts:read, contacts:write, messages:write and conversations:read.";
  if (status === 429) return "Vartify's limit of 60 requests a minute was reached. Wait a minute and try again.";
  if (data.errors && typeof data.errors === "object") {
    const parts = Object.entries(data.errors as Record<string, unknown>).map(
      ([field, msgs]) => `${field}: ${Array.isArray(msgs) ? msgs.join(", ") : String(msgs)}`
    );
    return `${typeof data.message === "string" ? data.message : "Vartify rejected the request"} (${parts.join("; ")})`;
  }
  const detail = typeof data.error === "string" ? data.error : typeof data.message === "string" ? data.message : null;
  return detail ?? `Vartify replied with HTTP ${status}.`;
}

/** Lead fields the welcome automation can put into a template's {{1}}, {{2}}… */
export const WELCOME_VAR_FIELDS = [
  { key: "name", label: "Lead name" },
  { key: "firstName", label: "Lead first name" },
  { key: "company", label: "Lead firm / company" },
  { key: "product", label: "Product" },
  { key: "assignee", label: "Assigned person's name" },
] as const;

export type WelcomeVarField = (typeof WELCOME_VAR_FIELDS)[number]["key"];

export function isWelcomeVarField(v: unknown): v is WelcomeVarField {
  return WELCOME_VAR_FIELDS.some((f) => f.key === v);
}

/**
 * Fills the welcome template's variables from the lead, in order. Returns
 * null if any comes out blank — Vartify (and Meta) reject an empty variable,
 * so a lead missing, say, a company is skipped rather than half-messaged.
 */
export function welcomeTemplateVars(
  fields: WelcomeVarField[],
  lead: { name: string; company: string | null; product: string | null },
  assigneeName: string | null
): string[] | null {
  const values = fields.map((f) => {
    switch (f) {
      case "name":
        return lead.name;
      case "firstName":
        return lead.name.trim().split(/\s+/)[0] ?? "";
      case "company":
        return lead.company ?? "";
      case "product":
        return lead.product ?? "";
      case "assignee":
        return assigneeName ?? "";
    }
  });
  return values.every((v) => v.trim()) ? values.map((v) => v.trim()) : null;
}

/** One welcome template choice: the approved template, its language, and the lead field for each {{n}}, in order. */
export interface WelcomeChoice {
  template: string;
  language: string | null;
  vars: WelcomeVarField[];
}

/**
 * Reads WhatsAppSettings.welcomeByProduct. Anything malformed, or saved for a
 * product that is no longer on the list, is dropped rather than trusted.
 */
export function parseWelcomeByProduct(raw: unknown): Partial<Record<LeadProduct, WelcomeChoice>> {
  const out: Partial<Record<LeadProduct, WelcomeChoice>> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [product, value] of Object.entries(raw)) {
    if (!isLeadProduct(product) || !value || typeof value !== "object") continue;
    const { template, language, vars } = value as Record<string, unknown>;
    if (typeof template !== "string" || !template) continue;
    out[product] = {
      template,
      language: typeof language === "string" ? language : null,
      vars: Array.isArray(vars) ? vars.filter(isWelcomeVarField) : [],
    };
  }
  return out;
}

/**
 * The welcome template a new lead gets: its product's own when one is set,
 * otherwise the default. Null means no welcome for this lead (the default is
 * off and its product has none).
 */
export function pickWelcomeTemplate(
  product: string | null,
  byProduct: Partial<Record<LeadProduct, WelcomeChoice>>,
  fallback: WelcomeChoice | null
): WelcomeChoice | null {
  return (isLeadProduct(product) ? byProduct[product] : undefined) ?? fallback;
}

/** How many {{n}} slots a template body has — Vartify's variable_count when it gives one. */
export function templateVariableCount(t: { body?: string | null; variable_count?: number | null }): number {
  if (typeof t.variable_count === "number") return t.variable_count;
  const nums = [...(t.body ?? "").matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => Number(m[1]));
  return nums.length ? Math.max(...nums) : 0;
}
