import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { isModuleBlocked } from "@/lib/module-permissions-store";
import { listMeetingClients } from "@/lib/meeting-clients";

/** The clients to offer in the meeting form — read fresh each time, so a client added a moment ago is already in it. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (await isModuleBlocked(user, "MEETINGS")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.json({ clients: await listMeetingClients(user) }, { headers: { "Cache-Control": "no-store" } });
}
