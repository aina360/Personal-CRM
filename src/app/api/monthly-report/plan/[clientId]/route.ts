import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { dateFromKey } from "@/lib/attendance";
import { planBodySchema } from "@/lib/monthly-report";
import { canReportOnClient } from "@/lib/monthly-report-access";
import { Prisma } from "@/generated/prisma/client";

/** Save a client's content plan (start date, weekly pattern, posting time, platforms, edit due, service status). */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ clientId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { clientId } = await params;
  if (!(await canReportOnClient(user, clientId, "UPDATE"))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = planBodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  const p = parsed.data;

  const data = {
    startDate: p.startDate ? dateFromKey(p.startDate) : null,
    weeklyPattern: p.weeklyPattern as Prisma.InputJsonValue,
    postingTime: p.postingTime ?? null,
    platforms: p.platforms.join(",") || null,
    editDueDaysBefore: p.editDueDaysBefore,
    serviceStatus: p.serviceStatus,
  };
  await db.clientContentPlan.upsert({ where: { clientId }, create: { clientId, ...data }, update: data });
  return NextResponse.json({ ok: true });
}
