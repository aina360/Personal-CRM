import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { VARTIFY_DEFAULT_BASE_URL, describeVartifyError, templateVariableCount, toE164 } from "@/lib/vartify-core";

/**
 * Aina Tech's WhatsApp, through Vartify's REST API v1. One connection for the
 * whole company: the token saved under Admin → WhatsApp Settings belongs to
 * Aina Tech's own Vartify workspace, so
 * every send goes out from that one business number and every read only ever
 * sees that workspace's chats — Vartify scopes each token to its workspace.
 *
 * The token never leaves the server: every call here runs in an API route.
 */

export interface VartifyConfig {
  token: string;
  baseUrl: string;
  webhookSecret: string | null;
}

export class VartifyError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

/**
 * Deliberately no env-var fallback for the token: the only way in is the
 * settings page, which checks the token belongs to Aina Tech's Vartify
 * account before saving it (see PUT /api/whatsapp-settings).
 */
export async function getVartifyConfig(): Promise<VartifyConfig | null> {
  const row = await db.whatsAppSettings.findUnique({ where: { id: "default" } }).catch(() => null);
  if (!row?.apiToken) return null;
  return {
    token: decryptSecret(row.apiToken),
    baseUrl: vartifyBaseUrl(),
    webhookSecret: row.webhookSecret ? decryptSecret(row.webhookSecret) : null,
  };
}

function vartifyBaseUrl() {
  return (process.env.VARTIFY_BASE_URL?.trim() || VARTIFY_DEFAULT_BASE_URL).replace(/\/+$/, "");
}

export async function isWhatsAppConfigured(): Promise<boolean> {
  return !!(await getVartifyConfig());
}

async function call<T>(
  cfg: Pick<VartifyConfig, "token" | "baseUrl">,
  method: "GET" | "POST",
  path: string,
  body?: unknown
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${cfg.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    console.error(`[vartify] ${method} ${path} failed`, err);
    throw new VartifyError("Couldn't reach Vartify. Check the server's internet connection and try again.", 502);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new VartifyError(describeVartifyError(res.status, data), res.status);
  return data as T;
}

async function requireConfig(): Promise<VartifyConfig> {
  const cfg = await getVartifyConfig();
  if (!cfg) throw new VartifyError("WhatsApp isn't connected yet — an Admin can connect it under WhatsApp Settings.", 409);
  return cfg;
}

// ─── account ──────────────────────────────────────────────────────────────

export interface VartifyAccount {
  id: number;
  name: string | null;
  email: string | null;
}

/** GET /me — Vartify's connection test; tells us which Vartify user the token belongs to. */
export async function fetchVartifyAccount(token: string): Promise<VartifyAccount> {
  const d = await call<Record<string, unknown>>({ token, baseUrl: vartifyBaseUrl() }, "GET", "/me");
  const me = (d.data && typeof d.data === "object" ? d.data : d) as Record<string, unknown>;
  return {
    id: Number(me.id),
    name: typeof me.name === "string" ? me.name : null,
    email: typeof me.email === "string" ? me.email : null,
  };
}

// ─── templates ────────────────────────────────────────────────────────────

export interface VartifyTemplate {
  name: string;
  language: string;
  category: string | null;
  status: string;
  body: string;
  variableCount: number;
  headerText: string | null;
  footer: string | null;
  buttons: string[];
}

/**
 * GET /whatsapp/templates — the approved (sendable) templates, or with
 * `all` every template whatever Meta's verdict (pending, rejected…).
 */
export async function listVartifyTemplates(opts: { all?: boolean } = {}): Promise<VartifyTemplate[]> {
  const cfg = await requireConfig();
  const d = await call<{ data?: Record<string, unknown>[] }>(cfg, "GET", `/whatsapp/templates${opts.all ? "?status=all" : ""}`);
  return (d.data ?? []).map((t) => {
    const body = typeof t.body === "string" ? t.body : "";
    return {
      name: String(t.name ?? ""),
      language: String(t.language ?? "en"),
      category: typeof t.category === "string" ? t.category : null,
      status: String(t.status ?? ""),
      body,
      variableCount: templateVariableCount({ body, variable_count: typeof t.variable_count === "number" ? t.variable_count : null }),
      headerText: typeof t.header_text === "string" ? t.header_text : null,
      footer: typeof t.footer === "string" ? t.footer : null,
      buttons: Array.isArray(t.buttons)
        ? t.buttons.map((b) => (b && typeof b === "object" ? String((b as Record<string, unknown>).text ?? "") : "")).filter(Boolean)
        : [],
    };
  });
}

/**
 * POST /whatsapp/templates — creates the template in Aina Tech's Vartify
 * workspace and submits it to Meta, which usually decides within minutes.
 * Takes the payload from toVartifyTemplatePayload (whatsapp-templates-core).
 */
export async function createVartifyTemplate(payload: Record<string, unknown>): Promise<{ name: string; status: string; message: string | null }> {
  const cfg = await requireConfig();
  const d = await call<{ data?: Record<string, unknown>; message?: string }>(cfg, "POST", "/whatsapp/templates", payload);
  return {
    name: String(d.data?.name ?? payload.name ?? ""),
    status: String(d.data?.status ?? "PENDING"),
    message: typeof d.message === "string" ? d.message : null,
  };
}

// ─── sending ──────────────────────────────────────────────────────────────

export type WhatsAppContent =
  | { kind: "text"; text: string }
  | { kind: "template"; templateName: string; templateVars: string[]; templateLanguage?: string | null };

/**
 * POST /messages/send by phone number. Vartify creates or reuses the contact
 * for that number itself, so no separate /contacts call is needed. Free-form
 * text only reaches someone who messaged Aina Tech in the last 24 hours; any
 * other time it has to be an approved template.
 */
export async function sendWhatsApp(input: {
  phone: string;
  name?: string | null;
  sentBy: string;
  content: WhatsAppContent;
}): Promise<{ providerMessageId: string | null }> {
  const cfg = await requireConfig();
  const e164 = toE164(input.phone);
  if (!e164) throw new VartifyError("That isn't a valid phone number for WhatsApp.", 400);

  const payload: Record<string, unknown> = {
    channel: "whatsapp",
    phone: e164,
    sent_by: input.sentBy.slice(0, 120),
    opt_in_whatsapp: true,
  };
  if (input.name) payload.name = input.name.slice(0, 200);
  if (input.content.kind === "text") {
    payload.body = input.content.text;
  } else {
    payload.template_name = input.content.templateName;
    payload.template_vars = input.content.templateVars;
    if (input.content.templateLanguage) payload.template_language = input.content.templateLanguage;
  }

  const d = await call<{ provider_message_id?: string }>(cfg, "POST", "/messages/send", payload);
  return { providerMessageId: d.provider_message_id ?? null };
}

// ─── conversations ────────────────────────────────────────────────────────

export interface VartifyConversation {
  id: number;
  contactId: number | null;
  phone: string | null;
  contactName: string | null;
  windowOpen: boolean;
  lastInboundAt: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
  lastMessage: { body: string | null; direction: "in" | "out"; status: string | null; sentAt: string | null } | null;
}

export interface VartifyMessage {
  id: number;
  direction: "in" | "out";
  type: string;
  body: string | null;
  status: string | null;
  senderName: string | null;
  sentAt: string | null;
  hasMedia: boolean;
  error: string | null;
  templateName: string | null;
}

function toConversation(c: Record<string, unknown>): VartifyConversation {
  const contact = (c.contact && typeof c.contact === "object" ? c.contact : {}) as Record<string, unknown>;
  return {
    id: Number(c.id),
    contactId: c.contact_id != null ? Number(c.contact_id) : null,
    phone: typeof contact.phone_e164 === "string" ? contact.phone_e164 : null,
    contactName: typeof contact.name === "string" ? contact.name : null,
    windowOpen: c.window_open === true,
    lastInboundAt: typeof c.last_inbound_at === "string" ? c.last_inbound_at : null,
    lastMessageAt: typeof c.last_message_at === "string" ? c.last_message_at : null,
    unreadCount: Number(c.unread_count ?? 0),
    lastMessage: toLastMessage(c.last_message),
  };
}

function toLastMessage(raw: unknown): VartifyConversation["lastMessage"] {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, unknown>;
  return {
    body: typeof m.body === "string" ? m.body : null,
    direction: m.direction === "in" ? "in" : "out",
    status: typeof m.status === "string" ? m.status : null,
    sentAt: typeof m.sent_at === "string" ? m.sent_at : null,
  };
}

/**
 * GET /conversations?channel=whatsapp — newest first, 25 at a time. `cursor`
 * is the previous page's nextCursor. `q` matches part of a name or number.
 */
export async function listVartifyConversations(opts: {
  q?: string;
  filter?: "unread" | "unreplied";
  cursor?: string;
}): Promise<{ conversations: VartifyConversation[]; nextCursor: string | null }> {
  const cfg = await requireConfig();
  const params = new URLSearchParams({ channel: "whatsapp" });
  if (opts.q) params.set("q", opts.q);
  if (opts.filter) params.set(opts.filter, "1");
  if (opts.cursor) params.set("cursor", opts.cursor);
  const d = await call<{ data?: Record<string, unknown>[]; meta?: { next_cursor?: string | null } }>(
    cfg,
    "GET",
    `/conversations?${params.toString()}`
  );
  return { conversations: (d.data ?? []).map(toConversation), nextCursor: d.meta?.next_cursor ?? null };
}

/** GET /conversations/{id} — includes the contact's phone and whether the 24-hour window is open. */
export async function getVartifyConversation(id: number): Promise<VartifyConversation | null> {
  const cfg = await requireConfig();
  try {
    const d = await call<{ data?: Record<string, unknown> }>(cfg, "GET", `/conversations/${id}`);
    return d.data ? toConversation(d.data) : null;
  } catch (err) {
    if (err instanceof VartifyError && err.status === 404) return null;
    throw err;
  }
}

/**
 * The WhatsApp conversation with one phone number, or null if they've never
 * chatted. Vartify's `q` search matches part of the number, so the result is
 * narrowed to the exact one.
 */
export async function findVartifyConversationByPhone(phone: string): Promise<VartifyConversation | null> {
  const cfg = await requireConfig();
  const e164 = toE164(phone);
  if (!e164) return null;
  const q = encodeURIComponent(e164.slice(-10));
  const d = await call<{ data?: Record<string, unknown>[] }>(cfg, "GET", `/conversations?q=${q}&channel=whatsapp`);
  const match = (d.data ?? []).map(toConversation).find((c) => c.phone === e164);
  return match ?? null;
}

/** GET /conversations/{id}/messages?latest=1 — the newest page, oldest first. */
export async function listVartifyMessages(conversationId: number): Promise<VartifyMessage[]> {
  const cfg = await requireConfig();
  const d = await call<{ data?: Record<string, unknown>[] }>(cfg, "GET", `/conversations/${conversationId}/messages?latest=1&per_page=100`);
  return (d.data ?? []).map((m) => {
    const err = (m.error && typeof m.error === "object" ? m.error : null) as Record<string, unknown> | null;
    const tpl = (m.template && typeof m.template === "object" ? m.template : null) as Record<string, unknown> | null;
    return {
      id: Number(m.id),
      direction: m.direction === "in" ? "in" : "out",
      type: String(m.type ?? "text"),
      body: typeof m.body === "string" ? m.body : null,
      status: typeof m.status === "string" ? m.status : null,
      senderName: typeof m.sender_name === "string" ? m.sender_name : null,
      sentAt: typeof m.sent_at === "string" ? m.sent_at : typeof m.created_at === "string" ? m.created_at : null,
      hasMedia: !!m.media,
      error: err && typeof err.message === "string" ? err.message : null,
      templateName: tpl && typeof tpl.name === "string" ? tpl.name : null,
    };
  });
}

/** POST /conversations/{id}/read — clears Vartify's unread badge and sends the blue ticks. */
export async function markVartifyConversationRead(conversationId: number): Promise<void> {
  const cfg = await requireConfig();
  await call(cfg, "POST", `/conversations/${conversationId}/read`);
}
