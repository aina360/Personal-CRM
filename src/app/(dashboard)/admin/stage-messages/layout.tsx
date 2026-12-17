import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";

/** Company-admin only, like WhatsApp and Email Settings: it decides what every lead is sent. Not a module a grant can unlock. */
export default async function AdminStageMessagesLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) redirect("/");
  return <>{children}</>;
}
