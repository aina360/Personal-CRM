import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";
import { createDeviceCode } from "@/lib/attendance-machine-direct";

/** A new code for the machine's "Dev. Name". The old one stops working. */
export async function POST() {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  await createDeviceCode();
  return NextResponse.json({ ok: true });
}
