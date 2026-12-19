"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { IconChevronLeft, IconChevronRight, IconSearch } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle, useDialogState } from "@/components/ui/dialog";
import { Dropdown } from "@/components/ui/dropdown";
import { Input } from "@/components/ui/input";
import { SkeletonTable } from "@/components/ui/skeleton";
import { useToast } from "@/components/providers/toast-provider";
import { formatDuration, formatIstTime } from "@/lib/attendance-ui";
import type { DayKind, MonthDay, MonthTotals } from "@/lib/attendance-month";
import { cn } from "@/lib/utils";

type ReportDay = Omit<MonthDay, "checkIn" | "checkOut"> & { checkIn: string | null; checkOut: string | null };

interface Member {
  id: string;
  name: string;
  department: { id: string; name: string } | null;
  hasAttendance: boolean;
  days: ReportDay[];
  totals: MonthTotals;
}

interface Report {
  month: string;
  today: string;
  tracksLate: boolean;
  members: Member[];
}

const KIND: Record<DayKind, { letter: string; label: string; cls: string }> = {
  PRESENT: { letter: "P", label: "Present", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
  HALF_DAY: { letter: "H", label: "Half day", cls: "bg-amber-400/20 text-amber-700 dark:text-amber-400" },
  ABSENT: { letter: "A", label: "Absent", cls: "bg-red-500/15 text-red-700 dark:text-red-400" },
  LEAVE: { letter: "L", label: "Leave", cls: "bg-violet-500/15 text-violet-700 dark:text-violet-400" },
  REVIEW: { letter: "?", label: "To review", cls: "bg-orange-500 text-white" },
  TODAY: { letter: "•", label: "Today", cls: "bg-muted text-foreground" },
  OFF: { letter: "–", label: "Day off", cls: "text-muted-foreground/60" },
  HOLIDAY: { letter: "★", label: "Holiday", cls: "bg-blue-500/15 text-blue-700 dark:text-blue-400" },
  NONE: { letter: "", label: "", cls: "" },
};
const LEGEND: DayKind[] = ["PRESENT", "HALF_DAY", "ABSENT", "LEAVE", "REVIEW", "HOLIDAY", "OFF"];
const ALL = "";

const utc = (key: string) => new Date(`${key}T00:00:00.000Z`);
const monthLabel = (month: string) => utc(`${month}-01`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const weekday = (key: string) => utc(key).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};
const dayTitle = (d: ReportDay) =>
  [
    `${Number(d.date.slice(8))} ${weekday(d.date)}: ${KIND[d.kind].label}`,
    d.checkIn && `${formatIstTime(d.checkIn)} to ${d.checkOut ? formatIstTime(d.checkOut) : "no check-out"}`,
    d.late && "Late",
    d.note,
  ]
    .filter(Boolean)
    .join(" · ");

function Chip({ day }: { day: ReportDay }) {
  return <span className={cn("inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", KIND[day.kind].cls)}>{KIND[day.kind].label}</span>;
}

/**
 * Admin → Attendance → Monthly report: one row per member, as month totals or
 * as a day-by-day grid. Clicking a member opens their whole month.
 */
export default function MonthlyAttendancePage() {
  const toast = useToast();
  // Empty until the server says which month it is in India.
  const [month, setMonth] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"totals" | "days">("totals");
  const [q, setQ] = useState("");
  const [department, setDepartment] = useState(ALL);
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState<Member | null>(null);
  // Keeps the member around while the dialog animates closed.
  const { open: dialogOpen, value: dialog } = useDialogState(open);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/attendance/monthly${month ? `?month=${month}` : ""}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((data: Report) => !cancelled && setReport(data))
      .catch(() => !cancelled && toast.error("Couldn't load the report"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);

  const shown = month || report?.month || "";
  const departments = useMemo(() => {
    const byId = new Map((report?.members ?? []).flatMap((m) => (m.department ? [[m.department.id, m.department.name] as const] : [])));
    return [...byId].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [report]);

  const matching = (report?.members ?? []).filter(
    (m) => (!department || m.department?.id === department) && m.name.toLowerCase().includes(q.trim().toLowerCase())
  );
  const unused = matching.filter((m) => !m.hasAttendance).length;
  const rows = showAll ? matching : matching.filter((m) => m.hasAttendance);
  const toReview = rows.reduce((sum, m) => sum + m.totals.review, 0);
  const th = "whitespace-nowrap px-3 py-2 text-right font-medium";
  const td = "whitespace-nowrap px-3 py-2.5 text-right tabular-nums";
  const sticky = "sticky left-0 z-10 bg-card";

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/admin/attendance" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <IconChevronLeft className="h-4 w-4" />
          Attendance
        </Link>
        <h1 className="text-xl font-semibold">Monthly attendance report</h1>
        <p className="text-sm text-muted-foreground">
          Click a member to see every day. A working day with no check-in and no leave counts as absent.
        </p>
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-2 border-b border-border p-4">
          <div className="flex items-center gap-1">
            <Button type="button" size="sm" variant="outline" aria-label="Previous month" disabled={!shown} onClick={() => setMonth(shiftMonth(shown, -1))}>
              <IconChevronLeft className="h-4 w-4" />
            </Button>
            <span className="w-36 text-center text-sm font-semibold">{shown && monthLabel(shown)}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label="Next month"
              disabled={!report || shown >= report.today.slice(0, 7)}
              onClick={() => setMonth(shiftMonth(shown, 1))}
            >
              <IconChevronRight className="h-4 w-4" />
            </Button>
          </div>
          <div className="flex items-center gap-1" role="group" aria-label="View">
            <Button type="button" size="sm" variant={view === "totals" ? "default" : "outline"} aria-pressed={view === "totals"} onClick={() => setView("totals")}>
              Totals
            </Button>
            <Button type="button" size="sm" variant={view === "days" ? "default" : "outline"} aria-pressed={view === "days"} onClick={() => setView("days")}>
              Day by day
            </Button>
          </div>
          <div className="relative min-w-[160px] flex-1 sm:max-w-xs">
            <IconSearch className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Search by name" placeholder="Search a member" value={q} onChange={(e) => setQ(e.target.value)} className="pl-8" />
          </div>
          {departments.length > 1 && (
            <div className="w-52">
              <Dropdown value={department} onChange={setDepartment} options={[{ value: ALL, label: "All departments" }, ...departments]} />
            </div>
          )}
        </CardContent>

        <CardContent className={cn("p-0 transition-opacity", loading && report && "opacity-50")}>
          {!report ? (
            <div className="p-4">{loading ? <SkeletonTable rows={8} columns={8} /> : <p className="py-8 text-center text-sm text-muted-foreground">The report couldn&apos;t be loaded.</p>}</div>
          ) : rows.length === 0 ? (
            <p className="px-4 py-12 text-center text-sm text-muted-foreground">No attendance in {monthLabel(shown)} for these members.</p>
          ) : view === "totals" ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground">
                    <th className={cn(sticky, "px-4 py-2 text-left font-medium")}>Member</th>
                    <th className={th}>Working days</th>
                    <th className={th}>Present</th>
                    <th className={th}>Half day</th>
                    <th className={th}>Leave</th>
                    <th className={th}>Absent</th>
                    <th className={th}>To review</th>
                    {report.tracksLate && <th className={th}>Late</th>}
                    <th className={th}>Total hours</th>
                    <th className={th}>Average a day</th>
                    <th className={cn(th, "pr-4")}>Attendance</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ totals: t, ...m }) => (
                    <tr key={m.id} className="border-b border-border/50 last:border-0">
                      <td className={cn(sticky, "px-4 py-2.5")}>
                        <button type="button" className="text-left font-medium hover:underline" onClick={() => setOpen({ ...m, totals: t })}>
                          {m.name}
                        </button>
                        {m.department && <p className="text-xs text-muted-foreground">{m.department.name}</p>}
                      </td>
                      <td className={td}>{t.workingDays}</td>
                      <td className={td}>{t.present}</td>
                      <td className={td}>{t.halfDay}</td>
                      <td className={td}>{t.leave}</td>
                      <td className={cn(td, t.absent > 0 && "font-medium text-destructive")}>{t.absent}</td>
                      <td className={cn(td, t.review > 0 && "font-medium text-orange-600 dark:text-orange-400")}>{t.review}</td>
                      {report.tracksLate && <td className={td}>{t.late}</td>}
                      <td className={td}>{formatDuration(t.workedMinutes)}</td>
                      <td className={td}>{formatDuration(t.averageMinutes)}</td>
                      <td className={cn(td, "pr-4 font-medium")}>{t.percent === null ? "—" : `${t.percent}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="text-xs">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th className={cn(sticky, "min-w-40 px-4 py-2 text-left font-medium")}>Member</th>
                      {rows[0].days.map((d) => (
                        <th key={d.date} className={cn("px-0.5 py-2 text-center font-medium", d.date === report.today && "text-foreground")}>
                          <span className="block text-[10px]">{weekday(d.date).slice(0, 2)}</span>
                          {Number(d.date.slice(8))}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((m) => (
                      <tr key={m.id} className="border-b border-border/50 last:border-0">
                        <td className={cn(sticky, "whitespace-nowrap px-4 py-1.5 text-sm")}>
                          <button type="button" className="font-medium hover:underline" onClick={() => setOpen(m)}>
                            {m.name}
                          </button>
                        </td>
                        {m.days.map((d) => (
                          <td key={d.date} className="p-0.5">
                            <span
                              title={d.kind === "NONE" ? undefined : dayTitle(d)}
                              className={cn("flex h-7 w-7 items-center justify-center rounded font-semibold", KIND[d.kind].cls)}
                            >
                              {KIND[d.kind].letter}
                            </span>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-border px-4 py-3 text-xs text-muted-foreground">
                {LEGEND.map((k) => (
                  <span key={k} className="inline-flex items-center gap-1.5">
                    <span className={cn("flex h-5 w-5 items-center justify-center rounded font-semibold", KIND[k].cls)}>{KIND[k].letter}</span>
                    {KIND[k].label}
                  </span>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {report && (
        <div className="flex flex-col gap-1 text-sm text-muted-foreground">
          {toReview > 0 && (
            <p>
              {toReview} {toReview === 1 ? "day is" : "days are"} to review: there is no check-out, or it is waiting for approval. They don&apos;t count as
              present until you correct or approve them on the{" "}
              <Link href="/admin/attendance" className="text-teal-text underline">
                Attendance page
              </Link>
              .
            </p>
          )}
          <p>Attendance is present days plus half of the half days, out of the working days so far. Leave counts as a working day.</p>
          {!report.tracksLate && (
            <p>
              To see late arrivals, add a full-day shift in{" "}
              <Link href="/admin/attendance/settings" className="text-teal-text underline">
                Attendance settings
              </Link>
              .
            </p>
          )}
          {unused > 0 && (
            <p>
              {unused} {unused === 1 ? "member has" : "members have"} no attendance or leave in this month.{" "}
              <button type="button" className="text-teal-text underline" onClick={() => setShowAll((v) => !v)}>
                {showAll ? "Hide them" : "Show them"}
              </button>
            </p>
          )}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={(v) => !v && setOpen(null)}>
        <DialogContent size="lg">
          {dialog && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {dialog.name}, {monthLabel(dialog.days[0].date.slice(0, 7))}
                </DialogTitle>
              </DialogHeader>
              <DialogBody>
                <dl className="mb-4 grid grid-cols-3 gap-2 text-center sm:grid-cols-6">
                  {[
                    ["Present", dialog.totals.present],
                    ["Half day", dialog.totals.halfDay],
                    ["Leave", dialog.totals.leave],
                    ["Absent", dialog.totals.absent],
                    ["To review", dialog.totals.review],
                    ["Hours", formatDuration(dialog.totals.workedMinutes)],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-md border border-border px-2 py-2">
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd className="text-sm font-semibold tabular-nums">{value}</dd>
                    </div>
                  ))}
                </dl>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-muted-foreground">
                        <th className="py-2 pr-3 font-medium">Day</th>
                        <th className="py-2 pr-3 font-medium">Status</th>
                        <th className="py-2 pr-3 font-medium">Check-in</th>
                        <th className="py-2 pr-3 font-medium">Check-out</th>
                        <th className="py-2 pr-3 font-medium">Hours</th>
                        <th className="py-2 font-medium">Note</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dialog.days
                        .filter((d) => d.kind !== "NONE")
                        .map((d) => (
                          <tr key={d.date} className="border-b border-border/50 last:border-0">
                            <td className="whitespace-nowrap py-1.5 pr-3 tabular-nums">
                              {d.date.slice(8)} <span className="text-muted-foreground">{weekday(d.date)}</span>
                            </td>
                            <td className="py-1.5 pr-3">
                              <Chip day={d} />
                            </td>
                            <td className="whitespace-nowrap py-1.5 pr-3 tabular-nums">
                              {formatIstTime(d.checkIn)}
                              {d.late && <span className="ml-1.5 text-xs font-medium text-orange-600 dark:text-orange-400">Late</span>}
                            </td>
                            <td className="whitespace-nowrap py-1.5 pr-3 tabular-nums">{formatIstTime(d.checkOut)}</td>
                            <td className="whitespace-nowrap py-1.5 pr-3 tabular-nums">{formatDuration(d.workedMinutes)}</td>
                            <td className="py-1.5 text-xs text-muted-foreground">{d.note}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </DialogBody>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
