import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { clockTime, REPORT_SHEET_COLUMNS, reportSheets, type ReportSheetEntry } from "@/lib/monthly-report-sheet";
import { buildXlsx, columnLetter, sheetNames } from "@/lib/xlsx";

const entry = (over: Partial<ReportSheetEntry> = {}): ReportSheetEntry => ({
  clientId: "a",
  clientName: "Alpha",
  date: "2026-09-14",
  title: "Ganesh Chaturthi",
  script: "Before you invest",
  pages: 1,
  postedOn: null,
  postingTime: null,
  notes: null,
  posts: [{ platform: "INSTAGRAM", type: "POST", status: "POSTED", postLink: "https://example.com/p/1" }],
  ...over,
});

const column = (header: string) => REPORT_SHEET_COLUMNS.findIndex((c) => c.header === header);

describe("reportSheets", () => {
  it("uses the team's columns in order", () => {
    expect(REPORT_SHEET_COLUMNS.map((c) => c.header)).toEqual([
      "Sr. No", "Month", "Type", "Title", "Script", "Length/Pages", "Given at", "Status", "Posting Date", "Posting Time", "Posted Link", "Notes",
    ]);
  });

  it("writes one row per piece of content", () => {
    const [sheet] = reportSheets([entry({ postingTime: "18:00", notes: "ok" })]);
    expect(sheet.name).toBe("Alpha");
    expect(sheet.rows).toEqual([
      [1, "September", "Post", "Ganesh Chaturthi", "Before you invest", 1, null, "Posted", { date: "2026-09-14" }, "6:00 PM", "https://example.com/p/1", "ok"],
    ]);
  });

  it("gives each client a tab and restarts Sr. No every month", () => {
    const sheets = reportSheets([
      entry({ clientId: "z", clientName: "Zeta" }),
      entry({ date: "2026-10-02" }),
      entry({ date: "2026-09-20" }),
      entry({ date: "2026-09-01" }),
    ]);
    expect(sheets.map((s) => s.name)).toEqual(["Alpha", "Zeta"]);
    expect(sheets[0].rows.map((r) => [r[0], r[column("Month")]])).toEqual([[1, "September"], [2, "September"], [1, "October"]]);
  });

  it("names each platform when they differ, and prefers the actual posted date", () => {
    const [sheet] = reportSheets([
      entry({
        postedOn: "2026-09-16",
        posts: [
          { platform: "INSTAGRAM", type: "REEL", status: "POSTED", postLink: "https://example.com/r" },
          { platform: "FACEBOOK", type: "REEL", status: "SCHEDULED", postLink: null },
        ],
      }),
    ]);
    const row = sheet.rows[0];
    expect(row[column("Type")]).toBe("Reel");
    expect(row[column("Status")]).toBe("Instagram: Posted\nFacebook: Scheduled");
    expect(row[column("Posted Link")]).toBe("Instagram: https://example.com/r");
    expect(row[column("Posting Date")]).toEqual({ date: "2026-09-16" });
  });

  it("formats times on a 12-hour clock", () => {
    expect([clockTime(null), clockTime("00:05"), clockTime("12:00"), clockTime("23:30")]).toEqual(["", "12:05 AM", "12:00 PM", "11:30 PM"]);
  });
});

describe("buildXlsx", () => {
  const read = (bytes: Uint8Array) => Object.fromEntries(Object.entries(unzipSync(bytes)).map(([k, v]) => [k, strFromU8(v)]));

  it("writes typed text as text, never as a formula, and keeps the XML valid", () => {
    const files = read(buildXlsx(reportSheets([entry({ title: '=HYPERLINK("x") <b> & \u0007done' })])));
    const sheet = files["xl/worksheets/sheet1.xml"];
    expect(sheet).toContain("=HYPERLINK(&quot;x&quot;) &lt;b&gt; &amp; done");
    expect(sheet).not.toContain("<f>");
    // 2026-09-14 as an Excel day number.
    expect(sheet).toContain("<v>46279</v>");
  });

  it("keeps tab names legal and unique", () => {
    const long = "A very long client name that Excel would refuse";
    const names = sheetNames(["A/B: [x]", "alpha", "Alpha", long, long]);
    expect(names[0]).toBe("A B x");
    expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(names.length);
    expect(names.every((n) => n.length <= 31)).toBe(true);
  });

  it("letters columns past Z", () => {
    expect([columnLetter(0), columnLetter(11), columnLetter(25), columnLetter(26)]).toEqual(["A", "L", "Z", "AA"]);
  });
});
