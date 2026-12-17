import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";

/** Company-admin only, like WhatsApp and Email Settings: it decides how every lead may move. Not a module a grant can unlock. */
export default async function AdminBlueprintLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) redirect("/");
  return <>{children}</>;
}
