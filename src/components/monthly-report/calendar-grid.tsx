"use client";

import { format } from "date-fns";
import { Card, CardContent } from "@/components/ui/card";
import { IconPlus } from "@/components/icons";
import { labelOf, monthBounds, REPORT_PLATFORMS, REPORT_STATUSES, REPORT_TYPES, type ReportStatus, type ReportType } from "@/lib/monthly-report";
import type { PostLine, ReportClient, ReportEntry } from "@/components/monthly-report/types";
import { cn } from "@/lib/utils";

type Tone = "posted" | "left" | "working" | "idea";

const TONES: Record<Tone, { label: string; className: string }> = {
  posted: { label: "Posted", className: "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400" },
  working: { label: "In progress", className: "bg-amber-500/20 text-amber-600 dark:text-amber-400" },
  idea: { label: "Idea", className: "bg-muted text-muted-foreground" },
  left: { label: "Left", className: "bg-destructive/20 text-destructive" },
};

/** One colour for a content type that may go to several platforms: green only once every line is posted. */
function toneOf(statuses: ReportStatus[]): Tone {
  if (statuses.includes("LEFT")) return "left";
  if (statuses.every((s) => s === "POSTED")) return "posted";
  if (statuses.every((s) => s === "IDEA")) return "idea";
  return "working";
}

/** An entry's lines grouped by type, so "Reel on Instagram + Facebook" is one chip. */
function typeGroups(lines: PostLine[]) {
  const groups = new Map<ReportType, PostLine[]>();
  for (const line of lines) groups.set(line.type, [...(groups.get(line.type) ?? []), line]);
  return [...groups];
}

/** Every client down the side, every date of the month across: what is planned, posted and left, client by client. */
export function CalendarGrid({
  year,
  month,
  today,
  clients,
  entries,
  lineMatches,
  onOpen,
  onAdd,
  onPlan,
}: {
  year: number;
  month: number;
  today: string;
  clients: ReportClient[];
  entries: ReportEntry[];
  /** The type/status filter, applied per platform line. */
  lineMatches: (line: PostLine) => boolean;
  onOpen: (entry: ReportEntry) => void;
  onAdd: (clientId: string, date: string) => void;
  onPlan: (client: ReportClient) => void;
}) {
  const { from, to } = monthBounds(year, month);
  const days = Array.from({ length: Number(to.slice(8)) }, (_, i) => {
    const key = `${from.slice(0, 8)}${String(i + 1).padStart(2, "0")}`;
    const date = new Date(year, month - 1, i + 1);
    return { key, day: i + 1, weekday: format(date, "EEE"), sunday: date.getDay() === 0 };
  });

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
        {Object.values(TONES).map((t) => (
          <span key={t.label} className={cn("rounded px-2 py-0.5 font-medium", t.className)}>
            {t.label}
          </span>
        ))}
        <span>Click content to update it, or an empty date to add.</span>
      </div>
      <Card>
        <CardContent className="p-0">
          {/* Scrolls both ways inside the card, so the dates and client names stay in view. */}
          <div className="max-h-[70vh] overflow-auto rounded-xl">
            <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  <th className="sticky left-0 top-0 z-30 w-36 min-w-36 border-b border-r border-border bg-card px-3 md:w-64 md:min-w-64 md:px-4 py-3 text-left font-medium text-muted-foreground">
                    Client
                  </th>
                  {days.map((d) => (
                    <th
                      key={d.key}
                      className={cn("sticky top-0 z-20 w-24 min-w-24 md:w-28 md:min-w-28 border-b border-r border-border/60 bg-card py-2 text-center text-base font-semibold", d.key === today && "text-primary")}
                    >
                      <span className={cn("block text-xs font-medium text-muted-foreground", d.sunday && "text-destructive")}>{d.weekday}</span>
                      {d.day}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {clients.map((client) => {
                  const mine = entries.filter((e) => e.clientId === client.id);
                  const groups = mine.flatMap((e) => typeGroups(e.posts.filter(lineMatches)));
                  const posted = groups.filter(([, lines]) => toneOf(lines.map((l) => l.status)) === "posted").length;
                  const byType = REPORT_TYPES.map((t) => ({ t, n: groups.filter(([type]) => type === t.value).length })).filter((x) => x.n > 0);
                  const paused = client.plan && client.plan.serviceStatus !== "ACTIVE";
                  return (
                    <tr key={client.id}>
                      <th className="sticky left-0 z-10 w-36 max-w-36 border-b border-r border-border/60 bg-card px-3 py-3 md:w-64 md:max-w-64 md:px-4 text-left align-top font-normal">
                        <p className="truncate text-sm font-semibold md:text-base">{client.name}</p>
                        {groups.length > 0 ? (
                          <p className="text-muted-foreground">
                            <span className="font-medium text-foreground">
                              {posted}/{groups.length}
                            </span>{" "}
                            posted
                            <span className="block text-xs">{byType.map((x) => `${x.t.label} ${x.n}`).join(" · ")}</span>
                          </p>
                        ) : (
                          <p className="text-muted-foreground">Nothing this month</p>
                        )}
                        {paused ? (
                          <p className="text-amber-600 dark:text-amber-400">Service {client.plan!.serviceStatus.toLowerCase()}</p>
                        ) : (
                          (!client.plan || client.canUpdate) && (
                            <button type="button" onClick={() => onPlan(client)} className="text-primary hover:underline">
                              {client.plan ? "Content plan" : "Set content plan"}
                            </button>
                          )
                        )}
                      </th>
                      {days.map((d) => {
                        const onDay = mine.filter((e) => e.date === d.key);
                        return (
                          <td key={d.key} className={cn("group h-24 border-b border-r border-border/60 p-1.5 text-center align-top", d.sunday && "bg-muted/40", d.key === today && "bg-primary/5")}>
                            <div className="flex h-full flex-col items-stretch gap-1.5">
                              {onDay.flatMap((e) =>
                                typeGroups(e.posts.filter(lineMatches)).map(([type, lines]) => {
                                  const tone = TONES[toneOf(lines.map((l) => l.status))];
                                  const detail = lines.map((l) => `${labelOf(REPORT_PLATFORMS, l.platform)}: ${labelOf(REPORT_STATUSES, l.status)}`).join(", ");
                                  return (
                                    <button
                                      key={`${e.id}-${type}`}
                                      type="button"
                                      onClick={() => onOpen(e)}
                                      title={`${e.title}\n${labelOf(REPORT_TYPES, type)} — ${detail}`}
                                      aria-label={`${client.name}, ${d.key}, ${labelOf(REPORT_TYPES, type)}, ${tone.label}: ${e.title}`}
                                      className={cn("w-full rounded-md px-2 py-1.5 text-sm font-semibold transition-opacity hover:opacity-75", tone.className)}
                                    >
                                      {labelOf(REPORT_TYPES, type)}
                                    </button>
                                  );
                                })
                              )}
                              {client.canCreate && (
                                <button
                                  type="button"
                                  onClick={() => onAdd(client.id, d.key)}
                                  aria-label={`Add content for ${client.name} on ${d.key}`}
                                  className={cn(
                                    "flex w-full items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-primary/10 focus-visible:opacity-100 group-hover:opacity-100",
                                    onDay.length === 0 ? "h-full" : "h-6"
                                  )}
                                >
                                  <IconPlus className="h-4 w-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
