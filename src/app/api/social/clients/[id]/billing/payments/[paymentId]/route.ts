import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { dateFromKey } from "@/lib/attendance";
import { billingAccess } from "@/lib/client-billing-store";
import { overLimit } from "@/lib/client-billing";
import { logSocialClientActivity } from "@/lib/social-media";

type Params = { params: Promise<{ id: string; paymentId: string }> };

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional();

const patchSchema = z.object({
  label: z.string().trim().min(1).max(100).optional(),
  percent: z.number().positive().max(100).optional(),
  dueDate: date,
  /** A date means ticked, null means not. */
  invoiceSentOn: date,
  receivedOn: date,
  note: z.string().trim().max(500).nullable().optional(),
});

async function findPayment({ params }: Params) {
  const { id, paymentId } = await params;
  const access = await billingAccess(id, "UPDATE");
  if (access.error) return { error: access.error };
  const payment = await db.clientPayment.findFirst({ where: { id: paymentId, clientId: id }, omit: { invoiceData: true } });
  if (!payment) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { user: access.user, clientId: id, payment };
}

export async function PATCH(req: NextRequest, context: Params) {
  const found = await findPayment(context);
  if (found.error) return found.error;
  const { user, clientId, payment } = found;

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Please check the values entered" }, { status: 400 });
  const { dueDate, invoiceSentOn, receivedOn, ...rest } = parsed.data;

  if (rest.percent !== undefined) {
    const others = await db.clientPayment.findMany({ where: { clientId, id: { not: payment.id } }, select: { percent: true } });
    const message = overLimit(others.reduce((sum, p) => sum + Number(p.percent), rest.percent));
    if (message) return NextResponse.json({ error: message }, { status: 400 });
  }

  const day = (key: string | null | undefined) => (key === undefined ? undefined : key ? dateFromKey(key) : null);
  await db.clientPayment.update({
    where: { id: payment.id },
    data: { ...rest, dueDate: day(dueDate), invoiceSentOn: day(invoiceSentOn), receivedOn: day(receivedOn) },
    select: { id: true },
  });

  const label = rest.label ?? payment.label;
  if (invoiceSentOn !== undefined && !!invoiceSentOn !== !!payment.invoiceSentOn) {
    await logSocialClientActivity(clientId, user.id, invoiceSentOn ? "invoice_marked_sent" : "invoice_unmarked", { label });
  }
  if (receivedOn !== undefined && !!receivedOn !== !!payment.receivedOn) {
    await logSocialClientActivity(clientId, user.id, receivedOn ? "payment_received" : "payment_unmarked", { label });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, context: Params) {
  const found = await findPayment(context);
  if (found.error) return found.error;

  await db.clientPayment.delete({ where: { id: found.payment.id }, select: { id: true } });
  await logSocialClientActivity(found.clientId, found.user.id, "payment_removed", { label: found.payment.label });

  return NextResponse.json({ ok: true });
}
