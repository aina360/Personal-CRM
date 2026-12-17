import { db } from "@/lib/db";
import { isAdmin, isDepartmentAdmin, type PermissionUser } from "@/lib/permissions";
import {
  BLUEPRINT_KEYS,
  blueprintKeyFor,
  canMake,
  parseTransitions,
  stageLabel,
  suggestedTransitions,
  transitionMissing,
  type BlueprintKey,
  type BlueprintLeadValues,
  type Journey,
  type MoverContext,
  type Transition,
} from "@/lib/lead-blueprint-core";

/** A journey as saved, or the suggested one (off) when it was never saved. */
export async function getJourney(key: BlueprintKey): Promise<Journey> {
  const row = await db.leadBlueprint.findUnique({ where: { key } });
  if (!row) return { key, enabled: false, transitions: suggestedTransitions(key) };
  return { key, enabled: row.enabled, transitions: parseTransitions(row.transitions, key) };
}

export async function getJourneys(): Promise<Journey[]> {
  const rows = await db.leadBlueprint.findMany();
  const byKey = new Map(rows.map((r) => [r.key, r]));
  return BLUEPRINT_KEYS.map((key) => {
    const row = byKey.get(key);
    return row
      ? { key, enabled: row.enabled, transitions: parseTransitions(row.transitions, key) }
      : { key, enabled: false, transitions: suggestedTransitions(key) };
  });
}

function moverOf(user: PermissionUser): MoverContext {
  return { userId: user.id, isAdmin: isAdmin(user), isDepartmentAdmin: isDepartmentAdmin(user), departmentId: user.departmentId };
}

interface BlueprintLead extends BlueprintLeadValues {
  status: string;
  departmentId: string | null;
}

/**
 * The moves this person can make on this lead right now, when its journey is
 * on. Null when the journey is off: the stage can then be picked freely.
 */
export async function movesFor(
  user: PermissionUser,
  lead: BlueprintLead
): Promise<{ key: BlueprintKey; moves: Transition[]; anyStage: boolean } | null> {
  const key = blueprintKeyFor(lead.product);
  const journey = await getJourney(key);
  if (!journey.enabled) return null;
  const mover = moverOf(user);
  // anyStage: Admins can still put a lead in any stage, outside the journey.
  return { key, moves: journey.transitions.filter((t) => t.from === lead.status && canMake(t, mover, lead)), anyStage: mover.isAdmin };
}

/**
 * Checks a stage change against the lead's journey. `after` is the lead as it
 * will be once the update is saved, so fields filled in the same update count.
 * Returns the move being made (null when the journey is off, or an Admin
 * moved the lead outside it), or the reason it isn't allowed.
 */
export async function checkMove(
  user: PermissionUser,
  before: BlueprintLead,
  after: BlueprintLead,
  during: { note?: string | null; checked?: string[] }
): Promise<{ ok: true; move: Transition | null } | { ok: false; error: string }> {
  // The journey of the product the lead will have, so choosing the product in the same move counts.
  const key = blueprintKeyFor(after.product);
  const journey = await getJourney(key);
  if (!journey.enabled) return { ok: true, move: null };

  const mover = moverOf(user);
  const move = journey.transitions.find((t) => t.from === before.status && t.to === after.status);
  if (!move) {
    if (mover.isAdmin) return { ok: true, move: null };
    const allowed = journey.transitions.filter((t) => t.from === before.status).map((t) => stageLabel(key, t.to));
    return {
      ok: false,
      error: `The ${key === "default" ? "lead" : key} blueprint doesn't allow ${stageLabel(key, before.status)} → ${stageLabel(key, after.status)}.${
        allowed.length ? ` From here a lead can go to: ${allowed.join(", ")}.` : ""
      }`,
    };
  }
  if (!canMake(move, mover, before)) {
    return { ok: false, error: `"${move.name}" can only be done by ${move.who === "OWNER" ? "the lead's assigned person" : move.who === "DEPT_ADMIN" ? "a department admin" : "an Admin"}.` };
  }
  const missing = transitionMissing(move, after, during);
  if (missing.length && !mover.isAdmin) return { ok: false, error: `To "${move.name}", still needed: ${missing.join("; ")}.` };
  return { ok: true, move };
}
