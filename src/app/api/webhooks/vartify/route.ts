import { NextRequest, NextResponse, after } from "next/server";
import { db } from "@/lib/db";
import { getVartifyConfig } from "@/lib/vartify";
import { verifyVartifySignature } from "@/lib/vartify-core";
import { processInboundWhatsApp } from "@/lib/whatsapp-leads";

export const dynamic = "force-dynamic";

/**
 * Vartify's outbound webhook for Aina Tech's WhatsApp — register this URL in
 * Vartify (Settings → Webhooks) for the message.received event, signed in as
 * the Aina Tech account, and paste the secret it shows into WhatsApp Settings.
 *
 * Public (no session): the HMAC signature is the only proof a delivery came
 * from Vartify, so an unsigned, wrongly signed or stale (> 5 min) request is
 * refused, and with no secret saved nothing is accepted at all. The secret
 * belongs to the one endpoint registered in Aina Tech's workspace, so events
 * from any other Vartify workspace can't verify here.
 *
 * Vartify waits 10 seconds and retries on anything but 2xx, so this only
 * stores the message and answers; looking up the chat and the lead happens
 * after the response.
 */
export async function POST(req: NextRequest) {
  const rawBody = await req.text();

  const cfg = await getVartifyConfig();
  if (!cfg?.webhookSecret) {
    return NextResponse.json({ error: "WhatsApp webhook isn't set up" }, { status: 503 });
  }
  if (!verifyVartifySignature(rawBody, req.headers.get("x-webhook-signature"), cfg.webhookSecret)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const event = req.headers.get("x-webhook-event") ?? (typeof payload.event === "string" ? payload.event : "");
  if (event !== "message.received") {
    // contact.created, campaign.completed…: acknowledged, nothing to do in the CRM.
    return NextResponse.json({ ok: true });
  }

  const message = (payload.message && typeof payload.message === "object" ? payload.message : {}) as Record<string, unknown>;
  const messageId = Number(message.id);
  const conversationId = Number(message.conversation_id);
  if (!Number.isInteger(messageId) || !Number.isInteger(conversationId) || message.channel !== "whatsapp") {
    return NextResponse.json({ ok: true });
  }

  // vartifyMessageId is unique, so a retried delivery is recognised and skipped.
  const existing = await db.whatsAppInbound.findUnique({ where: { vartifyMessageId: messageId }, select: { id: true } });
  if (existing) return NextResponse.json({ ok: true });

  const inbound = await db.whatsAppInbound
    .create({
      data: {
        vartifyMessageId: messageId,
        conversationId,
        body: typeof message.body === "string" ? message.body.slice(0, 10_000) : null,
      },
    })
    .catch(() => null); // lost a race with a concurrent retry of the same message
  if (!inbound) return NextResponse.json({ ok: true });

  after(async () => {
    try {
      await processInboundWhatsApp(inbound.id);
    } catch (err) {
      console.error("[webhook:vartify] processing failed", err);
    }
  });

  return NextResponse.json({ ok: true });
}
