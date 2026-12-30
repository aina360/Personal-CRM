import type { Server } from "http";
import type { MachineMessage, MachineReply } from "./src/lib/attendance-machine-direct";

export function createMachineListener(handle: (message: MachineMessage) => Promise<MachineReply>): Server;
