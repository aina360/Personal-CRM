import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { dateFromKey, keyFromDate } from "@/lib/attendance";
import { addDaysToKey, labelOf, monthBounds, plannedSlots, REPORT_TYPES, type ReportPlatform, type WeeklyPattern } from "@/lib/monthly-report";
import { reportClientsWhere } from "@/lib/monthly-report-access";

const bodySchema = z.object({
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
  /** Omit to create the month for every active client with a plan. */
  clientId: z.string().min(1).nullable().optional(),
});

/**
 * Creates the month's blank entries from each active client's weekly pattern.
 * Content already on a date for that type is left alone, so running it again
 * only fills what's missing.
 */
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const where = await reportClientsWhere(user, "CREATE");
  if (!where) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  const { year, month, clientId } = parsed.data;
  const { from, to } = monthBounds(year, month);

  const clients = await db.socialClient.findMany({
    where: { AND: [where, clientId ? { id: clientId } : {}, { contentPlan: { serviceStatus: "ACTIVE" } }] },
    select: {
      id: true,
      contentPlan: true,
      reportEntries: {
        where: { date: { gte: dateFromKey(from), lte: dateFromKey(to) } },
        select: { date: true, posts: { select: { type: true } } },
      },
    },
  });

  let created = 0;
  for (const client of clients) {
    const plan = client.contentPlan!;
    const slots = plannedSlots({
      year,
      month,
      pattern: (plan.weeklyPattern ?? {}) as WeeklyPattern,
      startDate: plan.startDate ? keyFromDate(plan.startDate) : null,
      existing: new Set(client.reportEntries.flatMap((e) => e.posts.map((p) => `${keyFromDate(e.date)}|${p.type}`))),
    });
    // A plan with no platforms still needs one line to carry the type and status.
    const platforms = (plan.platforms ? plan.platforms.split(",") : ["INSTAGRAM"]) as ReportPlatform[];
    await db.$transaction(
      slots.map((slot) =>
        db.clientReportEntry.create({
          data: {
            clientId: client.id,
            date: dateFromKey(slot.date),
            title: `${labelOf(REPORT_TYPES, slot.type)} (title pending)`,
            editDueDate: dateFromKey(addDaysToKey(slot.date, -plan.editDueDaysBefore)),
            postingTime: plan.postingTime,
            createdById: user.id,
            posts: { create: platforms.map((platform, position) => ({ platform, type: slot.type, status: "IDEA" as const, position })) },
          },
        })
      )
    );
    created += slots.length;
  }

  return NextResponse.json({ created, clients: clients.length });
}
