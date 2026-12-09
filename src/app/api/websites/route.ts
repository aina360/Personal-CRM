import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { dateFromKey } from "@/lib/attendance";
import { websiteBodySchema } from "@/lib/websites";
import { getWebsiteAccess, serializeWebsite, websiteSelect } from "@/lib/websites-access";

/** Every website, plus what this person may do with them. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const access = await getWebsiteAccess(user);
  if (!access.canRead) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const websites = await db.website.findMany({ select: websiteSelect, orderBy: { companyName: "asc" } });
  return NextResponse.json({ websites: websites.map(serializeWebsite), access });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await getWebsiteAccess(user)).canCreate) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = websiteBodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  const { hostingRenewalDate, ...body } = parsed.data;

  const website = await db.website.create({
    data: { ...body, hostingRenewalDate: hostingRenewalDate ? dateFromKey(hostingRenewalDate) : null, createdById: user.id },
    select: websiteSelect,
  });
  return NextResponse.json({ website: serializeWebsite(website) }, { status: 201 });
}
