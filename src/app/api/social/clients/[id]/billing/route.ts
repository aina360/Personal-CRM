import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { dateFromKey } from "@/lib/attendance";
import { billingAccess, loadBilling } from "@/lib/client-billing-store";
import { getSocialClientForUser, logSocialClientActivity } from "@/lib/social-media";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await billingAccess(id, "READ");
  if (access.error) return access.error;

  const canEdit = (await getSocialClientForUser(access.user, access.membership, id, "UPDATE")) !== "forbidden";
  return NextResponse.json({ ...(await loadBilling(id)), canEdit });
}

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional();
const text = (max: number) => z.string().trim().max(max).nullable().optional();

const detailsSchema = z.object({
  service: text(190),
  projectValue: z.number().min(0).max(1_000_000_000).nullable().optional(),
  startDate: date,
  deliveryDate: date,
  renewalDate: date,
  websiteUrl: text(500),
  gstNumber: text(20),
  address: text(1000),
});

/** Saves the project details. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await billingAccess(id, "UPDATE");
  if (access.error) return access.error;

  const parsed = detailsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Please check the values entered" }, { status: 400 });
  const { startDate, deliveryDate, renewalDate, ...rest } = parsed.data;
  const day = (key: string | null | undefined) => (key === undefined ? undefined : key ? dateFromKey(key) : null);

  await db.socialClient.update({
    where: { id },
    data: { ...rest, startDate: day(startDate), deliveryDate: day(deliveryDate), renewalDate: day(renewalDate) },
  });
  await logSocialClientActivity(id, access.user.id, "billing_updated");

  return NextResponse.json({ ok: true });
}
