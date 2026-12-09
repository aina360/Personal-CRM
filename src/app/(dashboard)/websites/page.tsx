import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getWebsiteAccess } from "@/lib/websites-access";
import { WebsitesView } from "@/components/websites/websites-view";

export default async function WebsitesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!(await getWebsiteAccess(user)).canRead) redirect("/");

  return <WebsitesView />;
}
