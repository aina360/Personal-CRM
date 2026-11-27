import { z } from "zod";

/**
 * Client Monthly Report: the pure, client-safe half (options, validation and
 * month generation). Database access lives in monthly-report-access.ts so this
 * file can be imported by components and unit tested without a database.
 */

export const REPORT_PLATFORMS = [
  { value: "INSTAGRAM", label: "Instagram" },
  { value: "FACEBOOK", label: "Facebook" },
  { value: "LINKEDIN", label: "LinkedIn" },
  { value: "TWITTER", label: "Twitter / X" },
  { value: "YOUTUBE", label: "YouTube" },
] as const;

export const REPORT_TYPES = [
  { value: "POST", label: "Post" },
  { value: "CAROUSEL", label: "Carousel" },
  { value: "REEL", label: "Reel" },
  { value: "STORY", label: "Story" },
] as const;

export const REPORT_STATUSES = [
  { value: "IDEA", label: "Idea" },
  { value: "EDITING", label: "Editing" },
  { value: "EDITED", label: "Edited" },
  { value: "CHANGES", label: "Changes" },
  { value: "IN_REVIEW", label: "In Review" },
  { value: "APPROVED", label: "Approved" },
  { value: "SCHEDULED", label: "Scheduled" },
  { value: "POSTED", label: "Posted" },
  { value: "LEFT", label: "Left" },
] as const;

export const SERVICE_STATUSES = [
  { value: "ACTIVE", label: "Active" },
  { value: "PAUSED", label: "Paused" },
  { value: "STOPPED", label: "Stopped" },
] as const;

/** Monday first, as a content week is planned; the key is JS getDay (0=Sunday). */
export const WEEKDAYS = [
  { day: 1, label: "Monday" },
  { day: 2, label: "Tuesday" },
  { day: 3, label: "Wednesday" },
  { day: 4, label: "Thursday" },
  { day: 5, label: "Friday" },
  { day: 6, label: "Saturday" },
  { day: 0, label: "Sunday" },
] as const;

export type ReportPlatform = (typeof REPORT_PLATFORMS)[number]["value"];
export type ReportType = (typeof REPORT_TYPES)[number]["value"];
export type ReportStatus = (typeof REPORT_STATUSES)[number]["value"];
export type ServiceStatus = (typeof SERVICE_STATUSES)[number]["value"];
export type WeeklyPattern = Partial<Record<string, ReportType[]>>;

export const labelOf = (list: readonly { value: string; label: string }[], value: string) =>
  list.find((o) => o.value === value)?.label ?? value;

export const POST_METRICS = [
  { key: "views", label: "Views" },
  { key: "reach", label: "Reach" },
  { key: "likes", label: "Likes" },
  { key: "followers", label: "Followers +" },
  { key: "leads", label: "Leads" },
] as const;

const values = <T extends readonly { value: string }[]>(list: T) =>
  list.map((o) => o.value) as [T[number]["value"], ...T[number]["value"][]];

/** A real calendar day as "YYYY-MM-DD" (rejects 2026-02-30). */
export function isDateKey(v: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

const dateKey = z.string().refine(isDateKey, "Invalid date");
const optionalDate = dateKey.nullable().optional().or(z.literal("").transform(() => null));
const optionalTime = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Invalid time")
  .nullable()
  .optional()
  .or(z.literal("").transform(() => null));
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => v || null);
/** Links are rendered as anchors, so only http(s) is accepted: no javascript: or data: URLs. */
const optionalLink = optionalText(2000).refine((v) => v === null || /^https?:\/\/\S+$/i.test(v), "Links must start with http:// or https://");
const metric = z.coerce.number().int().min(0).max(2_000_000_000).default(0);

export const entryBodySchema = z.object({
  clientId: z.string().min(1),
  date: dateKey,
  title: z.string().trim().min(1, "Content title is required").max(190),
  script: optionalText(10000),
  caption: optionalText(5000),
  pages: z.coerce.number().int().min(0).max(1000).nullable().optional(),
  editDueDate: optionalDate,
  postedOn: optionalDate,
  postingTime: optionalTime,
  videoLink: optionalLink,
  notes: optionalText(3000),
  posts: z
    .array(
      z.object({
        platform: z.enum(values(REPORT_PLATFORMS)),
        type: z.enum(values(REPORT_TYPES)),
        status: z.enum(values(REPORT_STATUSES)),
        postLink: optionalLink,
        views: metric,
        reach: metric,
        likes: metric,
        followers: metric,
        leads: metric,
      })
    )
    .min(1, "Add at least one platform")
    .max(30),
});

export type EntryBody = z.infer<typeof entryBodySchema>;

export const planBodySchema = z.object({
  startDate: optionalDate,
  weeklyPattern: z.record(z.string().regex(/^[0-6]$/), z.array(z.enum(values(REPORT_TYPES))).max(8)).default({}),
  postingTime: optionalTime,
  platforms: z.array(z.enum(values(REPORT_PLATFORMS))).default([]),
  editDueDaysBefore: z.coerce.number().int().min(0).max(30).default(1),
  serviceStatus: z.enum(values(SERVICE_STATUSES)).default("ACTIVE"),
});

/** "YYYY-MM-DD" shifted by a number of days. */
export function addDaysToKey(key: string, days: number) {
  const d = new Date(`${key}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** First and last day of a month (month is 1-12). */
export function monthBounds(year: number, month: number) {
  const mm = String(month).padStart(2, "0");
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from: `${year}-${mm}-01`, to: `${year}-${mm}-${String(last).padStart(2, "0")}` };
}

/**
 * The (date, type) slots a weekly pattern produces for one month, skipping days
 * before the client's start date and slots that already have content, so
 * running it twice never duplicates anything.
 */
export function plannedSlots(opts: {
  year: number;
  month: number;
  pattern: WeeklyPattern;
  startDate: string | null;
  /** "YYYY-MM-DD|TYPE" for content that already exists. */
  existing: Set<string>;
}) {
  const { from, to } = monthBounds(opts.year, opts.month);
  const slots: { date: string; type: ReportType }[] = [];
  for (let date = from; date <= to; date = addDaysToKey(date, 1)) {
    if (opts.startDate && date < opts.startDate) continue;
    const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay();
    for (const type of new Set(opts.pattern[String(weekday)] ?? [])) {
      if (!opts.existing.has(`${date}|${type}`)) slots.push({ date, type });
    }
  }
  return slots;
}
