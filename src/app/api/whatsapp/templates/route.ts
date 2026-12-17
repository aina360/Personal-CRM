import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getVartifyConfig, listVartifyTemplates, VartifyError } from "@/lib/vartify";

/** Aina Tech's approved WhatsApp templates, for the lead chat's template picker. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await getVartifyConfig())) return NextResponse.json({ connected: false, templates: [] });

  try {
    return NextResponse.json({ connected: true, templates: await listVartifyTemplates() });
  } catch (err) {
    if (err instanceof VartifyError) return NextResponse.json({ error: err.message }, { status: 502 });
    throw err;
  }
}
