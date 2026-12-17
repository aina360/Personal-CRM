import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getWhatsAppAccess } from "@/lib/whatsapp-access";
import { getVartifyConfig, listVartifyConversations, VartifyError } from "@/lib/vartify";
import { findLeadsByPhones } from "@/lib/whatsapp-leads";

/**
 * The WhatsApp inbox: every chat on Aina Tech's number, newest first, read
 * live from Vartify (the CRM keeps no copy), each with the lead it belongs to
 * when the number matches one. Needs the WhatsApp module's Read access.
 */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await getWhatsAppAccess(user)).canRead) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!(await getVartifyConfig())) return NextResponse.json({ connected: false, conversations: [], nextCursor: null });

  const sp = req.nextUrl.searchParams;
  const q = sp.get("q")?.trim().slice(0, 60) || undefined;
  const f = sp.get("filter");
  const filter = f === "unread" || f === "unreplied" ? f : undefined;
  const cursor = sp.get("cursor")?.slice(0, 500) || undefined;

  try {
    const { conversations, nextCursor } = await listVartifyConversations({ q, filter, cursor });
    const leads = await findLeadsByPhones(conversations.map((c) => c.phone));
    return NextResponse.json({
      connected: true,
      conversations: conversations.map((c) => ({ ...c, lead: (c.phone && leads.get(c.phone)) || null })),
      nextCursor,
    });
  } catch (err) {
    if (err instanceof VartifyError) return NextResponse.json({ error: err.message }, { status: 502 });
    throw err;
  }
}
