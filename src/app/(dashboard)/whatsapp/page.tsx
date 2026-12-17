import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getWhatsAppAccess } from "@/lib/whatsapp-access";
import { WhatsAppInbox } from "@/components/whatsapp/whatsapp-inbox";

export default async function WhatsAppPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const access = await getWhatsAppAccess(user);
  if (!access.canRead) redirect("/");

  return <WhatsAppInbox access={access} />;
}
