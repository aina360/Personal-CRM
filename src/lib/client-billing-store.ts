import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getSocialClientForUser, getSocialMembership } from "@/lib/social-media";
import { keyFromDate } from "@/lib/attendance";

/** The signed-in user and the client, or the error response to send back. */
export async function billingAccess(clientId: string, action: "READ" | "UPDATE") {
  const user = await getCurrentUser();
  if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const membership = await getSocialMembership(user.id);
  const client = await getSocialClientForUser(user, membership, clientId, action);
  if (client === "forbidden") return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  if (!client) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { user, membership, client };
}

const dateKey = (d: Date | null) => (d ? keyFromDate(d) : null);

/** Everything the Billing tab shows. The PDF bytes stay in the database. */
export async function loadBilling(clientId: string) {
  const [client, payments] = await Promise.all([
    db.socialClient.findUniqueOrThrow({
      where: { id: clientId },
      select: {
        service: true,
        projectValue: true,
        startDate: true,
        deliveryDate: true,
        renewalDate: true,
        websiteUrl: true,
        gstNumber: true,
        address: true,
      },
    }),
    db.clientPayment.findMany({
      where: { clientId },
      omit: { invoiceData: true },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    }),
  ]);

  return {
    details: {
      ...client,
      projectValue: client.projectValue === null ? null : Number(client.projectValue),
      startDate: dateKey(client.startDate),
      deliveryDate: dateKey(client.deliveryDate),
      renewalDate: dateKey(client.renewalDate),
    },
    payments: payments.map((p) => ({
      id: p.id,
      label: p.label,
      percent: Number(p.percent),
      dueDate: dateKey(p.dueDate),
      invoiceSentOn: dateKey(p.invoiceSentOn),
      receivedOn: dateKey(p.receivedOn),
      note: p.note,
      invoiceFileName: p.invoiceFileName,
      invoiceFilePath: p.invoiceFilePath,
    })),
  };
}

export type Billing = Awaited<ReturnType<typeof loadBilling>>;
