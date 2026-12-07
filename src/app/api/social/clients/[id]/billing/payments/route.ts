import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { billingAccess } from "@/lib/client-billing-store";
import { parseSplit, partLabels } from "@/lib/client-billing";
import { logSocialClientActivity } from "@/lib/social-media";

/** Adds payment parts from text such as "40, 30, 30". */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await billingAccess(id, "UPDATE");
  if (access.error) return access.error;

  const parsed = z.object({ split: z.string().max(200) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });

  const existing = await db.clientPayment.findMany({ where: { clientId: id }, select: { percent: true, position: true } });
  const parts = parseSplit(parsed.data.split, existing.reduce((sum, p) => sum + Number(p.percent), 0));
  if (typeof parts === "string") return NextResponse.json({ error: parts }, { status: 400 });

  const labels = partLabels(parts.length, existing.length);
  const start = existing.reduce((max, p) => Math.max(max, p.position + 1), 0);
  await db.clientPayment.createMany({
    data: parts.map((percent, i) => ({ clientId: id, label: labels[i], percent, position: start + i })),
  });
  await logSocialClientActivity(id, access.user.id, "payment_added", { split: parts.join(", ") });

  return NextResponse.json({ ok: true }, { status: 201 });
}
