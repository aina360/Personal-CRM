import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";
import { reportClientsWhere } from "@/lib/monthly-report-access";
import { MonthlyReportView } from "@/components/monthly-report/report-view";

export default async function MonthlyReportPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!(await reportClientsWhere(user, "READ"))) redirect("/");

  return <MonthlyReportView canDownload={isAdmin(user)} />;
}
