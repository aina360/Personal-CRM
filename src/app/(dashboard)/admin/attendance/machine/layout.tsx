import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";

/** Admins only, unlike the rest of Admin → Attendance: the machine covers every department. */
export default async function AttendanceMachineLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) redirect("/admin/attendance");
  return <>{children}</>;
}
