import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { dateFromKey, keyFromDate } from "@/lib/attendance";
import { entryBodySchema, monthBounds } from "@/lib/monthly-report";
import { canReportOnClient, reportClientsWhere, reportEntryInclude, serializeReportEntry } from "@/lib/monthly-report-access";
import { entryData } from "@/lib/monthly-report-data";

/** One month of entries (optionally one client's), plus the clients and their content plans. */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [readWhere, createWhere, updateWhere, deleteWhere] = await Promise.all([
    reportClientsWhere(user, "READ"),
    reportClientsWhere(user, "CREATE"),
    reportClientsWhere(user, "UPDATE"),
    reportClientsWhere(user, "DELETE"),
  ]);
  if (!readWhere) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const params = req.nextUrl.searchParams;
  const year = Number(params.get("year"));
  const month = Number(params.get("month"));
  if (!Number.isInteger(year) || year < 2000 || year > 2100 || !Number.isInteger(month) || month < 1 || month > 12) {
    return NextResponse.json({ error: "Choose a month and year." }, { status: 400 });
  }
  const { from, to } = monthBounds(year, month);
  const clientId = params.get("clientId");

  const ids = async (where: typeof createWhere) =>
    where ? new Set((await db.socialClient.findMany({ where, select: { id: true } })).map((c) => c.id)) : new Set<string>();

  const [clients, entries, creatable, updatable, deletable] = await Promise.all([
    db.socialClient.findMany({ where: readWhere, select: { id: true, name: true, contentPlan: true }, orderBy: { name: "asc" } }),
    db.clientReportEntry.findMany({
      where: {
        client: readWhere,
        ...(clientId && { clientId }),
        date: { gte: dateFromKey(from), lte: dateFromKey(to) },
      },
      include: reportEntryInclude,
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    }),
    ids(createWhere),
    ids(updateWhere),
    ids(deleteWhere),
  ]);

  return NextResponse.json({
    clients: clients.map((c) => ({
      id: c.id,
      name: c.name,
      canCreate: creatable.has(c.id),
      canUpdate: updatable.has(c.id),
      canDelete: deletable.has(c.id),
      plan: c.contentPlan && {
        startDate: c.contentPlan.startDate ? keyFromDate(c.contentPlan.startDate) : null,
        weeklyPattern: c.contentPlan.weeklyPattern ?? {},
        postingTime: c.contentPlan.postingTime,
        platforms: c.contentPlan.platforms ? c.contentPlan.platforms.split(",") : [],
        editDueDaysBefore: c.contentPlan.editDueDaysBefore,
        serviceStatus: c.contentPlan.serviceStatus,
      },
    })),
    entries: entries.map(serializeReportEntry),
  });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = entryBodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  const body = parsed.data;
  if (!(await canReportOnClient(user, body.clientId, "CREATE"))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const entry = await db.clientReportEntry.create({
    data: {
      ...entryData(body),
      clientId: body.clientId,
      createdById: user.id,
      updatedById: user.id,
      posts: { create: body.posts.map((p, position) => ({ ...p, position })) },
    },
    include: reportEntryInclude,
  });
  return NextResponse.json({ entry: serializeReportEntry(entry) }, { status: 201 });
}
