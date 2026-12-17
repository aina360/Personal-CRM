import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { getLeadForUser } from "@/lib/leads";
import { handOverLead, HandoverError } from "@/lib/lead-handover";

const bodySchema = z.object({
  departmentId: z.string().min(1),
  deliveryLeadId: z.string().min(1).nullable(),
  createClient: z.boolean(),
  createProject: z.boolean(),
  createTask: z.boolean(),
});

/**
 * Hands a Won lead over to delivery: the client record, the project with the
 * product's milestones and the handover task (see src/lib/lead-handover.ts).
 * Anyone who can edit the lead can do it, once.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const access = await getLeadForUser(user, id, "UPDATE");
  if (access === "forbidden") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!access) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });

  try {
    const handover = await handOverLead(user, id, parsed.data);
    return NextResponse.json({ handover }, { status: 201 });
  } catch (err) {
    if (err instanceof HandoverError) return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}
