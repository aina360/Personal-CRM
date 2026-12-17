import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";
import { getJourneys } from "@/lib/lead-blueprint";
import {
  BLUEPRINT_KEYS,
  LOST_REASONS,
  TRANSITION_FIELDS,
  TRANSITION_WHO,
  blueprintStages,
  journeyProblems,
  parseTransitions,
  suggestedTransitions,
  type BlueprintKey,
} from "@/lib/lead-blueprint-core";

/** What Admin → Blueprint shows: every journey with its stages, plus the blueprint's suggestion for each to reset to. */
async function snapshot() {
  const journeys = await getJourneys();
  return {
    fields: TRANSITION_FIELDS,
    who: TRANSITION_WHO,
    lostReasons: LOST_REASONS,
    journeys: journeys.map((j) => ({
      ...j,
      stages: blueprintStages(j.key),
      suggested: suggestedTransitions(j.key),
    })),
  };
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.json(await snapshot());
}

const putSchema = z.object({
  key: z.enum(BLUEPRINT_KEYS as [BlueprintKey, ...BlueprintKey[]]),
  enabled: z.boolean(),
  transitions: z.array(z.unknown()).max(60),
});

export async function PUT(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = putSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  const { key, enabled } = parsed.data;
  const transitions = parseTransitions(parsed.data.transitions, key);
  if (transitions.length !== parsed.data.transitions.length) {
    return NextResponse.json({ error: "A move uses a stage, field or person that isn't allowed here." }, { status: 400 });
  }
  const problems = journeyProblems(key, transitions);
  if (problems.length) return NextResponse.json({ error: problems[0], problems }, { status: 400 });

  const data = { enabled, transitions: transitions as object[], updatedById: user.id };
  await db.leadBlueprint.upsert({ where: { key }, create: { key, ...data }, update: data });
  return NextResponse.json(await snapshot());
}
