import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";
import { isMailConfigured } from "@/lib/mailer";
import { isWhatsAppConfigured } from "@/lib/vartify";
import { mergeTemplates } from "@/lib/message-templates";

/** Everything the Send message dialog needs besides the lead itself. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [saved, mailConfigured, whatsappConnected] = await Promise.all([
    db.clientMessageTemplate.findMany(),
    isMailConfigured(),
    isWhatsAppConfigured(),
  ]);

  return NextResponse.json({
    templates: mergeTemplates(saved),
    senderName: [user.name, user.surname].filter(Boolean).join(" "),
    canEdit: isAdmin(user),
    mailConfigured,
    whatsappConnected,
  });
}
