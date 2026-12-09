import { labelOf, REPORT_PLATFORMS, REPORT_STATUSES, REPORT_TYPES } from "@/lib/monthly-report";
import type { XlsxCell, XlsxColumn, XlsxSheet } from "@/lib/xlsx";

/**
 * The downloadable monthly report, laid out like the sheet the team already
 * keeps: one tab per client, one row per piece of content.
 */

export const REPORT_SHEET_COLUMNS: XlsxColumn[] = [
  { header: "Sr. No", width: 11, center: true },
  { header: "Month", width: 12, center: true },
  { header: "Type", width: 12, center: true },
  { header: "Title", width: 32 },
  { header: "Script", width: 60 },
  { header: "Length/Pages", width: 17, center: true },
  // Nothing in the CRM records this; the column stays blank to be filled by hand.
  { header: "Given at", width: 13, center: true },
  { header: "Status", width: 22, center: true },
  { header: "Posting Date", width: 17, center: true },
  { header: "Posting Time", width: 17, center: true },
  { header: "Posted Link", width: 40 },
  { header: "Notes", width: 30 },
];

export interface ReportSheetEntry {
  clientId: string;
  clientName: string;
  /** "YYYY-MM-DD" */
  date: string;
  title: string;
  script: string | null;
  pages: number | null;
  postedOn: string | null;
  postingTime: string | null;
  notes: string | null;
  posts: { platform: string; type: string; status: string; postLink: string | null }[];
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const monthName = (month: number) => MONTH_NAMES[month - 1];

/** "18:05" → "6:05 PM". */
export function clockTime(time: string | null) {
  if (!time) return "";
  const [h, m] = time.split(":");
  return `${Number(h) % 12 || 12}:${m} ${Number(h) < 12 ? "AM" : "PM"}`;
}

function entryRow(e: ReportSheetEntry, serial: number): XlsxCell[] {
  const platform = (value: string) => labelOf(REPORT_PLATFORMS, value);
  const statuses = [...new Set(e.posts.map((p) => p.status))];
  const links = e.posts.filter((p) => p.postLink);
  return [
    serial,
    monthName(Number(e.date.slice(5, 7))),
    [...new Set(e.posts.map((p) => labelOf(REPORT_TYPES, p.type)))].join(", "),
    e.title,
    e.script,
    e.pages,
    null,
    // One word when every platform agrees, otherwise a line for each platform.
    statuses.length === 1
      ? labelOf(REPORT_STATUSES, statuses[0])
      : e.posts.map((p) => `${platform(p.platform)}: ${labelOf(REPORT_STATUSES, p.status)}`).join("\n"),
    { date: e.postedOn ?? e.date },
    clockTime(e.postingTime),
    links.map((p) => (e.posts.length === 1 ? p.postLink : `${platform(p.platform)}: ${p.postLink}`)).join("\n"),
    e.notes,
  ];
}

/** One sheet per client (in name order); Sr. No counts from 1 again in each month. */
export function reportSheets(entries: ReportSheetEntry[]): XlsxSheet[] {
  const clients = new Map<string, ReportSheetEntry[]>();
  for (const e of entries) clients.set(e.clientId, [...(clients.get(e.clientId) ?? []), e]);

  return [...clients.values()]
    .sort((a, b) => a[0].clientName.localeCompare(b[0].clientName))
    .map((list) => {
      const counts = new Map<string, number>();
      const rows = [...list]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((e) => {
          const month = e.date.slice(0, 7);
          counts.set(month, (counts.get(month) ?? 0) + 1);
          return entryRow(e, counts.get(month)!);
        });
      return { name: list[0].clientName, columns: REPORT_SHEET_COLUMNS, rows };
    });
}
