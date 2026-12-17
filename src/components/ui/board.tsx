import { cn } from "@/lib/utils";

/**
 * Shared look for the Kanban boards (Leads, Tasks): tinted lanes, a coloured
 * dot per stage, a count pill, and an initials avatar for cards. Kept in one
 * place so every board in the CRM reads the same.
 */

/** One colour per pipeline stage, by enum value, across every board. */
const STAGE_COLORS: Record<string, string> = {
  // Leads
  NEW: "#0e7c78",
  CONTACTED: "#0284c7",
  MEETING: "#6d28d9",
  QUALIFIED: "#7c3aed",
  PROPOSAL_SENT: "#d97706",
  NEGOTIATION: "#ea580c",
  WON: "#059669",
  LOST: "#b71a20",
  // Tasks
  TODO: "#64748b",
  IN_PROGRESS: "#0284c7",
  REVIEW: "#d97706",
  COMPLETED: "#059669",
  CANCELLED: "#94a3b8",
};

export function stageColor(value: string) {
  return STAGE_COLORS[value] ?? "#0e7c78";
}

/** Lane container classes; pass whether a card is being dragged over it. */
export function boardLaneClass(isDragOver: boolean) {
  return cn(
    "flex min-h-0 w-72 shrink-0 flex-col gap-2.5 rounded-2xl border border-border/70 bg-muted/70 p-2 transition-colors",
    isDragOver && "border-primary/40 bg-primary/5"
  );
}

/** Card classes shared by board cards; layer state classes on top with cn(). */
export const boardCardClass =
  "group relative select-none rounded-xl p-3 transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-px hover:border-primary/30 hover:shadow-raised";

/** Lane heading: stage dot, label, count pill, plus any extra controls (children). */
export function BoardLaneHeader({
  value,
  label,
  count,
  children,
}: {
  value: string;
  label: string;
  count: number;
  children?: React.ReactNode;
}) {
  const color = stageColor(value);
  return (
    <div className="flex items-center justify-between gap-2 px-1.5 pt-1">
      <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color, boxShadow: `0 0 0 3px ${color}26` }} />
        <span className="truncate">{label}</span>
      </span>
      <div className="flex shrink-0 items-center gap-2">
        {children}
        <span className="min-w-6 rounded-full bg-background px-2 py-0.5 text-center text-xs font-semibold tabular-nums text-muted-foreground shadow-xs ring-1 ring-border/70">
          {count}
        </span>
      </div>
    </div>
  );
}

/** Up to two initials from a name ("Ramesh Bravisa Tree" → "RB"). */
export function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[1][0] : "")).toUpperCase();
}

/** A small round initials avatar, teal-tinted; size "sm" for footers. */
export function InitialsAvatar({ name, size = "md", className }: { name: string; size?: "sm" | "md"; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-accent font-semibold text-teal-text ring-1 ring-teal-text/15",
        size === "sm" ? "h-5 w-5 text-[9px]" : "h-8 w-8 text-xs",
        className
      )}
    >
      {initialsOf(name)}
    </span>
  );
}

/** "No leads" / "No tasks" inside an empty lane. */
export function BoardLaneEmpty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">{children}</div>
  );
}
