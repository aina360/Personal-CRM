import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";
import { dateFromKey } from "@/lib/attendance";
import { monthBounds } from "@/lib/monthly-report";
import { reportClientsWhere, reportEntryInclude, serializeReportEntry } from "@/lib/monthly-report-access";
import { monthName, reportSheets } from "@/lib/monthly-report-sheet";
import { buildXlsx } from "@/lib/xlsx";
import { slugify } from "@/lib/slug";

/** Admins only: the report as an Excel file, for one month, or a whole year when no month is given. */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const where = isAdmin(user) ? await reportClientsWhere(user, "READ") : null;
  if (!where) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const params = req.nextUrl.searchParams;
  const year = Number(params.get("year"));
  const month = params.has("month") ? Number(params.get("month")) : null;
  if (!Number.isInteger(year) || year < 2000 || year > 2100 || (month !== null && (!Number.isInteger(month) || month < 1 || month > 12))) {
    return NextResponse.json({ error: "Choose a month and year." }, { status: 400 });
  }
  const { from } = monthBounds(year, month ?? 1);
  const { to } = monthBounds(year, month ?? 12);
  const clientId = params.get("clientId");

  const entries = await db.clientReportEntry.findMany({
    where: {
      client: where,
      ...(clientId && { clientId }),
      date: { gte: dateFromKey(from), lte: dateFromKey(to) },
    },
    include: reportEntryInclude,
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
  });

  const period = month === null ? String(year) : `${monthName(month)} ${year}`;
  if (entries.length === 0) return NextResponse.json({ error: `There is no content in ${period} to download.` }, { status: 404 });

  const who = clientId ? slugify(entries[0].client.name) : "all-clients";
  const filename = `monthly-report-${who || "client"}-${slugify(period)}.xlsx`;
  return new Response(new Uint8Array(buildXlsx(reportSheets(entries.map(serializeReportEntry)))), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
