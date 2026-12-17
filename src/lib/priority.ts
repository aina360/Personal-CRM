/** Badge color for each Priority value (see the Prisma `Priority` enum) — shared by every module that shows one (Leads, Tasks, the dashboard). */
export const PRIORITY_VARIANT = {
  LOW: "secondary",
  // Teal, not crimson: Medium is the everyday case, and a board full of red
  // badges read as an alarm. Crimson/amber stay for what actually needs eyes.
  MEDIUM: "teal",
  HIGH: "warning",
  URGENT: "destructive",
} as const;
