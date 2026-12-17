import { db } from "@/lib/db";
import { isAdmin, type PermissionUser } from "@/lib/permissions";

export interface WhatsAppAccess {
  /** See the WhatsApp page and every chat on Aina Tech's number. */
  canRead: boolean;
  /** Reply in those chats. */
  canReply: boolean;
  /** Create message templates and submit them to Meta. */
  canCreateTemplates: boolean;
}

/**
 * Who may use the WhatsApp page (/whatsapp). Admins have everything; anyone
 * else needs a WHATSAPP grant in the Permission Manager — Read for the
 * inbox, Update to reply, Create for templates. A grant's "blocked" flag
 * wins over all three. A lead's own chat isn't governed by this: it follows
 * the lead's permissions (see /api/leads/[id]/whatsapp).
 */
export async function getWhatsAppAccess(user: PermissionUser): Promise<WhatsAppAccess> {
  if (isAdmin(user)) return { canRead: true, canReply: true, canCreateTemplates: true };
  const row = await db.userModulePermission.findUnique({ where: { userId_module: { userId: user.id, module: "WHATSAPP" } } });
  if (!row || row.blocked) return { canRead: false, canReply: false, canCreateTemplates: false };
  return {
    canRead: row.canRead || row.canUpdate || row.canCreate,
    canReply: row.canUpdate,
    canCreateTemplates: row.canCreate,
  };
}

/** Everyone who may read the inbox, for realtime updates: Admins are reached through the "admins" room. */
export async function whatsAppReaderIds(): Promise<string[]> {
  const rows = await db.userModulePermission.findMany({
    where: { module: "WHATSAPP", blocked: false, OR: [{ canRead: true }, { canUpdate: true }, { canCreate: true }] },
    select: { userId: true },
  });
  return rows.map((r) => r.userId);
}
