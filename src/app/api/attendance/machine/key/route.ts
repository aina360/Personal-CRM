import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";
import { createMachineKey } from "@/lib/attendance-machine";

/** A new key for the sync program. The old one stops working; this one is shown once. */
export async function POST() {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.json({ key: await createMachineKey() });
}
