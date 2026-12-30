import { randomInt } from "crypto";
import { db } from "@/lib/db";
import { keyFromDate } from "@/lib/attendance";
import { parseCompactTime, punchDayKey, readDirectPunch } from "@/lib/attendance-machine-core";
import { closeFinishedDays, getMachine, savePunches } from "@/lib/attendance-machine";

/**
 * Punches the machine sends to the CRM itself, through machine-listener.js.
 *
 * It has no password to send, only its Cloud ID, which is printed on its screen.
 * Its heartbeat also carries its "Dev. Name" though, which an Admin sets to a
 * code made here. So a heartbeat with the right code vouches for the address it
 * came from, and punches are only taken from such an address.
 */

export interface MachineMessage {
  kind: string;
  deviceId: string;
  ip: string;
  data: unknown;
}

/** What the machine understands. It repeats a punch until it gets "OK". */
export type MachineReply = "OK" | "ERROR" | "ERROR_NO_CMD";

/** The heartbeat comes every 20 seconds; this rides out a short break in it. */
const TRUST_MS = 60 * 60_000;
/** One code per second from an address, so the 8 digits can't be guessed. */
const TRY_EVERY_MS = 1000;
const SETTLE_EVERY_MS = 5 * 60_000;

interface LinkState {
  trusted: Map<string, number>;
  tried: Map<string, number>;
  settledAt: number;
  /** When a machine last connected without the right code. */
  refusedAt: number | null;
  /** How far the machine's clock is ahead (or, negative, behind). */
  clockAheadMs: number | null;
}

// On globalThis because each API route gets its own copy of this module.
const shared = globalThis as unknown as { __attendanceLink?: LinkState };
export const linkState = (shared.__attendanceLink ??= {
  trusted: new Map(),
  tried: new Map(),
  settledAt: 0,
  refusedAt: null,
  clockAheadMs: null,
});

/** Notes `ip`, forgetting addresses not heard from in `keepMs` so the map can't grow without end. */
function note(map: Map<string, number>, ip: string, now: number, keepMs: number) {
  map.set(ip, now);
  if (map.size > 1000) for (const [k, at] of map) if (now - at > keepMs) map.delete(k);
}

/** Makes a new code for the machine's "Dev. Name". The machine stops being accepted until it has it. */
export async function createDeviceCode(): Promise<void> {
  const machine = await getMachine();
  const deviceCode = String(randomInt(10_000_000, 100_000_000));
  await db.attendanceMachine.update({ where: { id: machine.id }, data: { deviceCode, cloudId: null, directSeenAt: null } });
  linkState.trusted.clear();
  linkState.refusedAt = null;
}

async function heartbeat({ deviceId, ip, data }: MachineMessage, now: number): Promise<void> {
  if (now - (linkState.tried.get(ip) ?? 0) < TRY_EVERY_MS) return;
  note(linkState.tried, ip, now, TRY_EVERY_MS);

  const machine = await getMachine();
  const { fk_name, fk_time } = (data ?? {}) as { fk_name?: unknown; fk_time?: unknown };
  if (!machine.deviceCode || typeof fk_name !== "string" || fk_name.trim() !== machine.deviceCode) {
    linkState.refusedAt = now;
    return;
  }

  note(linkState.trusted, ip, now, TRUST_MS);
  const clock = parseCompactTime(fk_time);
  linkState.clockAheadMs = clock && clock.getTime() - now;
  if (machine.cloudId !== deviceId || !machine.directSeenAt || now - machine.directSeenAt.getTime() > 60_000) {
    await db.attendanceMachine.update({ where: { id: machine.id }, data: { cloudId: deviceId, directSeenAt: new Date(now) } });
  }
  if (now - linkState.settledAt > SETTLE_EVERY_MS) {
    linkState.settledAt = now;
    await closeFinishedDays(machine);
  }
}

/** Acts on one message from the machine and says what to answer. Throws if a punch couldn't be stored. */
export async function handleMachineMessage(message: MachineMessage): Promise<MachineReply> {
  const now = Date.now();
  if (message.kind === "receive_cmd") {
    await heartbeat(message, now);
    return "ERROR_NO_CMD"; // The machine is asking for instructions, and there are none.
  }

  const machine = await getMachine();
  if (!machine.cloudId || machine.cloudId !== message.deviceId || now - (linkState.trusted.get(message.ip) ?? 0) > TRUST_MS) {
    return "ERROR";
  }
  // Staff photos and the like, already dropped by the listener. "OK" so punches get their turn.
  if (message.kind !== "realtime_glog") return "OK";

  if (!message.data) return "ERROR";
  const punch = readDirectPunch(message.data);
  // Refusing any of these would make the machine repeat it forever, holding up the punches behind it.
  if (!punch) return "OK";
  if (punch.at.getTime() > now + 10 * 60_000) {
    console.warn("Attendance machine: punch ignored, its time is in the future. Check the machine's clock.");
    return "OK";
  }
  if (punchDayKey(punch.at) >= keyFromDate(machine.startDate)) await savePunches([punch]);
  return "OK";
}
