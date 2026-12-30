"use client";

import { useCallback, useEffect, useState } from "react";
import { format, parseISO } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { Dropdown } from "@/components/ui/dropdown";
import { RowActionsMenu } from "@/components/ui/row-actions";
import { SkeletonTable } from "@/components/ui/skeleton";
import { IconEye, IconPencil, IconPlus, IconTrash } from "@/components/icons";
import { useToast } from "@/components/providers/toast-provider";
import { istDateKey } from "@/lib/attendance";
import { labelOf, REPORT_PLATFORMS, REPORT_STATUSES, REPORT_TYPES, type ReportStatus } from "@/lib/monthly-report";
import { CalendarGrid } from "@/components/monthly-report/calendar-grid";
import { DownloadMenu } from "@/components/monthly-report/download-menu";
import { EntryDialog } from "@/components/monthly-report/entry-dialog";
import { PlanDialog } from "@/components/monthly-report/plan-dialog";
import type { PostLine, ReportClient, ReportEntry } from "@/components/monthly-report/types";

const MONTHS = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: format(new Date(2000, i, 1), "MMMM") }));
const ALL = "ALL";

const STATUS_VARIANT: Record<ReportStatus, "success" | "warning" | "destructive" | "secondary"> = {
  IDEA: "secondary",
  EDITING: "warning",
  EDITED: "warning",
  CHANGES: "warning",
  IN_REVIEW: "warning",
  APPROVED: "warning",
  SCHEDULED: "warning",
  POSTED: "success",
  LEFT: "destructive",
};

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <Card>
      <CardContent className="p-3 sm:p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="mt-1 text-lg font-semibold tabular-nums sm:text-xl">{value}</p>
      </CardContent>
    </Card>
  );
}

export function MonthlyReportView({ canDownload }: { canDownload: boolean }) {
  const toast = useToast();
  const today = istDateKey();
  const [year, setYear] = useState(today.slice(0, 4));
  const [month, setMonth] = useState(String(Number(today.slice(5, 7))));
  const [clientId, setClientId] = useState(ALL);
  const [type, setType] = useState(ALL);
  const [status, setStatus] = useState(ALL);
  const [day, setDay] = useState("");
  const [data, setData] = useState<{ key: string; clients: ReportClient[]; entries: ReportEntry[] } | null>(null);
  const [view, setView] = useState<"grid" | "list">("grid");
  // clientId/date pre-fill a new entry started from a cell in the calendar.
  const [open, setOpen] = useState<{ entry: ReportEntry | null; clientId?: string; date?: string } | null>(null);
  const [planFor, setPlanFor] = useState<ReportClient | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ReportEntry | null>(null);
  const [creating, setCreating] = useState(false);

  const period = `${year}-${month}`;

  const load = useCallback(async () => {
    const res = await fetch(`/api/monthly-report?year=${year}&month=${month}`);
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error("Couldn't load the report", d.error);
      return setData({ key: `${year}-${month}`, clients: [], entries: [] });
    }
    setData({ key: `${year}-${month}`, clients: d.clients, entries: d.entries });
  }, [year, month, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const clients = data?.clients ?? [];
  // Only rows for the period on screen: a slower earlier request must not show under a newer month.
  const loading = data?.key !== period;
  const entries = (loading ? [] : data.entries)
    .filter((e) => clientId === ALL || e.clientId === clientId)
    .filter((e) => !day || e.date === day);
  // Type and status belong to the platform lines, so an entry matches when one line satisfies both.
  const lineMatches = (p: PostLine) => (type === ALL || p.type === type) && (status === ALL || p.status === status);
  const matches = (e: ReportEntry) => e.posts.some(lineMatches);
  const visible = entries.filter(matches);

  const lines = visible.flatMap((e) => e.posts).filter(lineMatches);
  // Counted per content item (posted once every matching platform line is), so Content = Posted + Left.
  const posted = visible.filter((e) => e.posts.filter(lineMatches).every((p) => p.status === "POSTED")).length;
  const sum = (key: "views" | "reach" | "leads") => lines.reduce((n, p) => n + p[key], 0).toLocaleString("en-IN");

  const selected = clients.find((c) => c.id === clientId);
  const shownClients = selected ? [selected] : clients;
  const canCreate = clients.some((c) => c.canCreate);
  const thisYear = Number(today.slice(0, 4));
  const years = Array.from({ length: 6 }, (_, i) => String(thisYear + 1 - i)).map((y) => ({ value: y, label: y }));

  async function createMonth() {
    setCreating(true);
    try {
      const res = await fetch("/api/monthly-report/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ year: Number(year), month: Number(month), clientId: clientId === ALL ? null : clientId }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) toast.error("Couldn't create the month", d.error);
      else if (d.clients === 0) toast.error("Nothing to create", "No active client here has a content plan yet. Choose a client and set its content plan.");
      else toast.success(d.created ? `${d.created} entries created` : "Already up to date", `${MONTHS[Number(month) - 1].label} ${year}`);
      // After a failure too: clients are generated one at a time, so some may have been created.
      load();
    } finally {
      setCreating(false);
    }
  }

  async function remove(entry: ReportEntry) {
    const res = await fetch(`/api/monthly-report/${entry.id}`, { method: "DELETE" });
    if (!res.ok) toast.error("Couldn't delete the entry");
    load();
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Client Monthly Report</h1>
          <p className="text-sm text-muted-foreground">Date-wise content for each client, month by month.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border border-border p-0.5" role="group" aria-label="View">
            {([["grid", "Client calendar"], ["list", "List"]] as const).map(([value, label]) => (
              <Button key={value} type="button" size="sm" variant={view === value ? "default" : "ghost"} aria-pressed={view === value} onClick={() => setView(value)}>
                {label}
              </Button>
            ))}
          </div>
          {selected && (
            <Button type="button" variant="outline" onClick={() => setPlanFor(selected)}>
              Content plan
            </Button>
          )}
          {canDownload && <DownloadMenu year={year} month={month} monthLabel={MONTHS[Number(month) - 1].label} clientId={selected?.id ?? null} />}
          {canCreate && (
            <>
              <Button type="button" variant="outline" disabled={creating || (!!selected && !selected.canCreate)} onClick={createMonth}>
                {creating ? "Creating…" : "Create month"}
              </Button>
              <Button type="button" onClick={() => setOpen({ entry: null })}>
                <IconPlus className="h-4 w-4" />
                Add content
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <Dropdown size="sm" className="w-full sm:w-28" value={year} options={years} onChange={(v) => { setYear(v); setDay(""); }} />
        <Dropdown size="sm" className="w-full sm:w-36" value={month} options={MONTHS} onChange={(v) => { setMonth(v); setDay(""); }} />
        <DatePicker
          className="w-full sm:w-44"
          placeholder="Any date"
          value={day}
          // Picking a date also moves the month and year to it.
          onChange={(v) => {
            setDay(v);
            if (v) {
              setYear(v.slice(0, 4));
              setMonth(String(Number(v.slice(5, 7))));
            }
          }}
        />
        <Dropdown size="sm" className="w-full sm:w-48" value={clientId} onChange={setClientId} options={[{ value: ALL, label: "All clients" }, ...clients.map((c) => ({ value: c.id, label: c.name }))]} />
        <Dropdown size="sm" className="w-full sm:w-36" value={type} onChange={setType} options={[{ value: ALL, label: "All types" }, ...REPORT_TYPES]} />
        <Dropdown size="sm" className="w-full sm:w-40" value={status} onChange={setStatus} options={[{ value: ALL, label: "All statuses" }, ...REPORT_STATUSES]} />
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-6">
        <Stat label="Content" value={visible.length} />
        <Stat label="Posted" value={posted} />
        <Stat label="Left" value={visible.length - posted} />
        <Stat label="Views" value={sum("views")} />
        <Stat label="Reach" value={sum("reach")} />
        <Stat label="Leads" value={sum("leads")} />
      </div>

      {loading ? (
        <SkeletonTable rows={6} columns={5} />
      ) : view === "grid" && clients.length > 0 ? (
        <CalendarGrid
          year={Number(year)}
          month={Number(month)}
          today={today}
          clients={shownClients}
          entries={visible}
          lineMatches={lineMatches}
          onOpen={(entry) => setOpen({ entry })}
          onAdd={(id, date) => setOpen({ entry: null, clientId: id, date })}
          onPlan={setPlanFor}
        />
      ) : visible.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            {clients.length === 0
              ? "No clients are available to you yet. Add a client in the Social Media module first."
              : "Nothing here for these filters. Add content, or use Create month for clients with a content plan."}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    {["Date", "Client", "Content title", "Platform · type · status", "Edit due", "Time", ""].map((h, i) => (
                      <th key={i} className="px-4 py-2.5 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((e) => {
                    const client = clients.find((c) => c.id === e.clientId);
                    // Overdue: the edit deadline has passed and a line is still at an early stage.
                    const overdue = !!e.editDueDate && e.editDueDate < today && e.posts.some((p) => ["IDEA", "EDITING", "CHANGES"].includes(p.status));
                    return (
                      <tr key={e.id} onClick={() => setOpen({ entry: e })} className="cursor-pointer border-b border-border/50 align-top transition-colors last:border-0 hover:bg-accent">
                        <td className="whitespace-nowrap px-4 py-3">
                          <p className="font-medium">{format(parseISO(e.date), "dd MMM yyyy")}</p>
                          <p className="text-xs text-muted-foreground">{format(parseISO(e.date), "EEEE")}</p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">{e.clientName}</td>
                        <td className="min-w-48 px-4 py-3">{e.title}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col gap-1">
                            {e.posts.map((p, i) => (
                              <div key={i} className="flex items-center gap-2 whitespace-nowrap">
                                <span className="text-muted-foreground">
                                  {labelOf(REPORT_PLATFORMS, p.platform)} · {labelOf(REPORT_TYPES, p.type)}
                                </span>
                                <Badge variant={STATUS_VARIANT[p.status]}>{labelOf(REPORT_STATUSES, p.status)}</Badge>
                                {p.postLink && (
                                  <a href={p.postLink} target="_blank" rel="noopener noreferrer" onClick={(ev) => ev.stopPropagation()} className="text-xs text-primary hover:underline">
                                    Open
                                  </a>
                                )}
                              </div>
                            ))}
                          </div>
                        </td>
                        <td className={`whitespace-nowrap px-4 py-3 ${overdue ? "text-destructive" : "text-muted-foreground"}`}>
                          {e.editDueDate ? format(parseISO(e.editDueDate), "dd MMM") : "—"}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{e.postingTime ?? "—"}</td>
                        <td className="px-4 py-3 text-right">
                          <RowActionsMenu
                            label={`Actions for ${e.title}`}
                            actions={[
                              client?.canUpdate
                                ? { key: "edit", label: "Edit", icon: <IconPencil className="h-4 w-4" />, onSelect: () => setOpen({ entry: e }) }
                                : { key: "view", label: "View", icon: <IconEye className="h-4 w-4" />, onSelect: () => setOpen({ entry: e }) },
                              ...(client?.canDelete
                                ? [{ key: "delete", label: "Delete", icon: <IconTrash className="h-4 w-4" />, destructive: true, onSelect: () => setDeleteTarget(e) }]
                                : []),
                            ]}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {open && (
        <EntryDialog
          entry={open.entry}
          clients={clients}
          defaultClientId={open.clientId ?? (clientId === ALL ? "" : clientId)}
          defaultDate={open.date ?? (day || (period === `${thisYear}-${Number(today.slice(5, 7))}` ? today : `${year}-${month.padStart(2, "0")}-01`))}
          onClose={() => setOpen(null)}
          onSaved={load}
        />
      )}
      {planFor && <PlanDialog client={planFor} onClose={() => setPlanFor(null)} onSaved={load} />}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(v) => !v && setDeleteTarget(null)}
        title="Delete this content entry?"
        description={deleteTarget ? `"${deleteTarget.title}" for ${deleteTarget.clientName} will be permanently deleted.` : ""}
        onConfirm={() => (deleteTarget ? remove(deleteTarget) : undefined)}
      />
    </div>
  );
}
