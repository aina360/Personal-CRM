import { z } from "zod";

/**
 * Websites: the sites the Software department builds and hosts. The pure,
 * client-safe half (options, validation, renewal maths and who counts as the
 * Software department). Database access lives in websites-access.ts so this
 * file can be used by components and unit tested without a database.
 */

export const WEBSITE_STATUSES = [
  { value: "DEPLOYED", label: "Deployed" },
  { value: "WAITING_FOR_APPROVAL", label: "Waiting for approval" },
  { value: "CLIENT_SENDING_DOMAIN_DETAILS", label: "Client sending domain details" },
] as const;

export type WebsiteStatusValue = (typeof WEBSITE_STATUSES)[number]["value"];

/** A standard status shows its label; a custom one is already the text someone typed. */
export const websiteStatusLabel = (value: string) => WEBSITE_STATUSES.find((s) => s.value === value)?.label ?? value;

export const MAX_CUSTOM_STATUS = 60;

/**
 * What gets stored for a status. Someone can type their own under "Other"; if what
 * they typed is a standard status (by name or code, any case) it is stored as that
 * standard one, so "deployed" and "Deployed" never become two different statuses.
 */
export function normalizeStatus(input: string): string {
  const text = input.trim().replace(/\s+/g, " ");
  const standard = WEBSITE_STATUSES.find((s) => s.value === text.toUpperCase() || s.label.toLowerCase() === text.toLowerCase());
  return standard ? standard.value : text;
}

/** The custom statuses in use, each once, for the "Other" choices people can pick again. */
export function customStatuses(statuses: string[]): string[] {
  const standard = new Set<string>(WEBSITE_STATUSES.map((s) => s.value));
  return [...new Set(statuses.filter((s) => !standard.has(s)))].sort((a, b) => a.localeCompare(b));
}

/**
 * Departments are admin-named, so "the Software department" is any whose name
 * or slug says software, website or web development.
 */
export function isSoftwareDepartment(department: { name: string; slug: string } | null | undefined): boolean {
  return !!department && [department.name, department.slug].some((v) => /software|website|web[\s_-]?dev/i.test(v));
}

/** A real calendar day as "YYYY-MM-DD" (rejects 2026-02-30). */
function isDateKey(v: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/**
 * The address a link opens. People type "example.com" without the scheme, so
 * that gets https:// added. Only http(s) is kept: the URL becomes an anchor, so
 * javascript: and data: addresses must never get through.
 */
export function normalizeWebsiteUrl(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  // Another scheme (javascript:, data:, ftp:, mailto: …) is refused; "example.com:8080" is a host and port, not a scheme.
  if (!/^https?:\/\//i.test(text) && /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(text)) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export const websiteBodySchema = z.object({
  companyName: z.string().trim().min(1, "Company name is required").max(190),
  websiteUrl: z
    .string()
    .trim()
    .max(500)
    .nullable()
    .optional()
    .transform((v, ctx) => {
      if (!v) return null;
      const url = normalizeWebsiteUrl(v);
      if (!url) ctx.addIssue({ code: "custom", message: "Enter a valid website address, like example.com" });
      return url;
    }),
  status: z
    .string()
    .transform(normalizeStatus)
    .refine((v) => v.length > 0, "Choose a status or type your own")
    .refine((v) => v.length <= MAX_CUSTOM_STATUS, `A status can be at most ${MAX_CUSTOM_STATUS} characters`),
  hostingRenewalDate: z
    .string()
    .nullable()
    .optional()
    .refine((v) => !v || isDateKey(v), "Invalid renewal date")
    .transform((v) => v || null),
  notes: z
    .string()
    .trim()
    .max(3000)
    .nullable()
    .optional()
    .transform((v) => v || null),
});

export type WebsiteBody = z.infer<typeof websiteBodySchema>;

const DAY = 86_400_000;

/** Whole days from `today` to `renewal` (both "YYYY-MM-DD"): negative once it has passed. */
export function daysUntil(renewal: string, today: string) {
  return Math.round((Date.parse(`${renewal}T00:00:00.000Z`) - Date.parse(`${today}T00:00:00.000Z`)) / DAY);
}

/** How a renewal date reads in the list, and whether it needs attention. */
export function renewalNote(renewal: string | null, today: string): { text: string; tone: "none" | "ok" | "soon" | "overdue" } {
  if (!renewal) return { text: "No date set", tone: "none" };
  const days = daysUntil(renewal, today);
  if (days < 0) return { text: `Overdue by ${-days} ${-days === 1 ? "day" : "days"}`, tone: "overdue" };
  if (days === 0) return { text: "Renews today", tone: "soon" };
  return { text: `In ${days} ${days === 1 ? "day" : "days"}`, tone: days <= 30 ? "soon" : "ok" };
}

/** What each action on the module needs; see websiteAccess. */
export interface WebsiteAccess {
  canRead: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
}

/**
 * Who may do what with Websites.
 *
 * - Admins: everything.
 * - A Permission Manager block removes everything.
 * - Members of the Software department can see, add and edit websites; deleting
 *   one is for their department's Admin.
 * - A Permission Manager grant gives exactly the actions ticked, and holding any
 *   of them lets the person open the list.
 */
export function websiteAccess(who: {
  isAdmin: boolean;
  isDepartmentAdmin: boolean;
  inSoftwareDepartment: boolean;
  blocked: boolean;
  grant: { canCreate: boolean; canRead: boolean; canUpdate: boolean; canDelete: boolean } | null;
}): WebsiteAccess {
  if (who.isAdmin) return { canRead: true, canCreate: true, canUpdate: true, canDelete: true };
  if (who.blocked) return { canRead: false, canCreate: false, canUpdate: false, canDelete: false };
  const g = who.grant;
  const member = who.inSoftwareDepartment;
  return {
    canRead: member || !!g?.canRead || !!g?.canCreate || !!g?.canUpdate || !!g?.canDelete,
    canCreate: member || !!g?.canCreate,
    canUpdate: member || !!g?.canUpdate,
    canDelete: (member && who.isDepartmentAdmin) || !!g?.canDelete,
  };
}
