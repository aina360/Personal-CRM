import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { billingAccess } from "@/lib/client-billing-store";
import { logSocialClientActivity } from "@/lib/social-media";
import { MAX_UPLOAD_BYTES, saveClientInvoice, UploadValidationError } from "@/lib/uploads";

type Params = { params: Promise<{ id: string; paymentId: string }> };

async function findPayment({ params }: Params) {
  const { id, paymentId } = await params;
  const access = await billingAccess(id, "UPDATE");
  if (access.error) return { error: access.error };
  const payment = await db.clientPayment.findFirst({ where: { id: paymentId, clientId: id }, omit: { invoiceData: true } });
  if (!payment) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { user: access.user, clientId: id, payment };
}

/** Attaches the invoice PDF for one payment part, replacing any earlier one. */
export async function POST(req: NextRequest, context: Params) {
  const found = await findPayment(context);
  if (found.error) return found.error;
  const { user, clientId, payment } = found;

  const formData = await req.formData().catch(() => null);
  const file = formData?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "No file provided" }, { status: 400 });
  if (!file.name.toLowerCase().endsWith(".pdf")) return NextResponse.json({ error: "Upload the invoice as a PDF" }, { status: 400 });
  if (file.size > MAX_UPLOAD_BYTES) return NextResponse.json({ error: "File exceeds the 10MB limit" }, { status: 400 });

  let saved: Awaited<ReturnType<typeof saveClientInvoice>>;
  try {
    saved = await saveClientInvoice(payment.id, file);
  } catch (err) {
    if (err instanceof UploadValidationError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }

  await db.clientPayment.update({
    where: { id: payment.id },
    data: { invoiceFileName: saved.fileName.slice(-150), invoiceFilePath: saved.filePath, invoiceData: saved.data },
    select: { id: true },
  });
  await logSocialClientActivity(clientId, user.id, "invoice_uploaded", { label: payment.label, fileName: saved.fileName });

  return NextResponse.json({ ok: true }, { status: 201 });
}

export async function DELETE(_req: NextRequest, context: Params) {
  const found = await findPayment(context);
  if (found.error) return found.error;
  const { user, clientId, payment } = found;

  await db.clientPayment.update({
    where: { id: payment.id },
    data: { invoiceFileName: null, invoiceFilePath: null, invoiceData: null },
    select: { id: true },
  });
  await logSocialClientActivity(clientId, user.id, "invoice_removed", { label: payment.label });

  return NextResponse.json({ ok: true });
}
