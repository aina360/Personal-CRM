"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dropdown } from "@/components/ui/dropdown";
import { Input } from "@/components/ui/input";
import { RowActionsMenu } from "@/components/ui/row-actions";
import { SkeletonTable } from "@/components/ui/skeleton";
import { IconExternalLink, IconPencil, IconPlus, IconTrash } from "@/components/icons";
import { useToast } from "@/components/providers/toast-provider";
import { istDateKey } from "@/lib/attendance";
import { customStatuses as customStatusesOf, renewalNote, WEBSITE_STATUSES, websiteStatusLabel, type WebsiteAccess } from "@/lib/websites";
import type { WebsiteRecord } from "@/lib/websites-access";
import { WebsiteDialog } from "@/components/websites/website-dialog";

const ALL = "ALL";

const STATUS_VARIANT: Record<string, "success" | "warning" | "secondary"> = {
  DEPLOYED: "success",
  WAITING_FOR_APPROVAL: "warning",
  CLIENT_SENDING_DOMAIN_DETAILS: "secondary",
};

const TONE_CLASS = { none: "text-muted-foreground", ok: "text-muted-foreground", soon: "text-status-warning-text", overdue: "text-status-destructive-text" } as const;

/** The address without https:// or a trailing slash, as link text. */
const shortUrl = (url: string) => url.replace(/^https?:\/\//i, "").replace(/\/$/, "");

function SiteLink({ url }: { url: string | null }) {
  if (!url) return <span className="text-muted-foreground">—</span>;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-primary [overflow-wrap:anywhere] hover:underline">
      {shortUrl(url)}
      <IconExternalLink className="h-3.5 w-3.5 shrink-0" />
    </a>
  );
}

/** A website's note, kept short in the list (the full text is in Edit). */
function Note({ text }: { text: string | null }) {
  return text ? <p className="mt-0.5 line-clamp-2 max-w-xs whitespace-pre-line text-xs font-normal text-muted-foreground">{text}</p> : null;
}

function StatusBadge({ status }: { status: string }) {
  return (
    <Badge className="max-w-44 whitespace-normal text-left" variant={STATUS_VARIANT[status] ?? "secondary"}>
      {websiteStatusLabel(status)}
    </Badge>
  );
}

function Renewal({ date, today }: { date: string | null; today: string }) {
  if (!date) return <span className="text-muted-foreground">—</span>;
  const note = renewalNote(date, today);
  return (
    <>
      <p className="font-medium">{format(parseISO(date), "dd MMM yyyy")}</p>
      <p className={`text-xs ${TONE_CLASS[note.tone]}`}>{note.text}</p>
    </>
  );
}

export function WebsitesView() {
  const toast = useToast();
  const today = istDateKey();
  const [data, setData] = useState<{ websites: WebsiteRecord[]; access: WebsiteAccess } | null>(null);
  const [status, setStatus] = useState(ALL);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<{ website: WebsiteRecord | null } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WebsiteRecord | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/websites");
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error("Couldn't load the websites", d.error);
      return setData({ websites: [], access: { canRead: false, canCreate: false, canUpdate: false, canDelete: false } });
    }
    setData(d);
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const access = data?.access;
  const customStatuses = useMemo(() => customStatusesOf((data?.websites ?? []).map((w) => w.status)), [data]);
  const websites = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (data?.websites ?? [])
      .filter((w) => status === ALL || w.status === status)
      .filter((w) => !term || [w.companyName, w.websiteUrl, w.notes].some((v) => (v ?? "").toLowerCase().includes(term)))
      // Renewal soonest first, so what needs paying next is on top; no date goes last.
      .sort((a, b) => (a.hostingRenewalDate ?? "9999").localeCompare(b.hostingRenewalDate ?? "9999") || a.companyName.localeCompare(b.companyName));
  }, [data, status, search]);

  async function remove(website: WebsiteRecord) {
    const res = await fetch(`/api/websites/${website.id}`, { method: "DELETE" });
    if (!res.ok) toast.error("Couldn't delete the website", (await res.json().catch(() => ({}))).error);
    load();
  }

  const actionsFor = (w: WebsiteRecord) => (
    <RowActionsMenu
      label={`Actions for ${w.companyName}`}
      actions={[
        ...(access?.canUpdate ? [{ key: "edit", label: "Edit", icon: <IconPencil className="h-4 w-4" />, onSelect: () => setOpen({ website: w }) }] : []),
        ...(access?.canDelete ? [{ key: "delete", label: "Delete", icon: <IconTrash className="h-4 w-4" />, destructive: true, onSelect: () => setDeleteTarget(w) }] : []),
      ]}
    />
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Websites</h1>
          <p className="text-sm text-muted-foreground">Sites we build and host, their status and when the hosting renews.</p>
        </div>
        {access?.canCreate && (
          <Button type="button" onClick={() => setOpen({ website: null })}>
            <IconPlus className="h-4 w-4" />
            Add website
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <Input className="w-full sm:w-64" type="search" placeholder="Search company, URL or notes…" aria-label="Search websites" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Dropdown size="sm" className="w-full sm:w-64" value={status} onChange={setStatus} options={[{ value: ALL, label: "All statuses" }, ...WEBSITE_STATUSES, ...customStatuses.map((s) => ({ value: s, label: s }))]} />
      </div>

      {!data ? (
        <SkeletonTable rows={5} columns={5} />
      ) : websites.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            {data.websites.length === 0 ? "No websites yet. Add the first one." : "No website matches these filters."}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <ul className="divide-y divide-border/50 sm:hidden">
              {websites.map((w) => (
                <li key={w.id} className="flex items-start justify-between gap-3 p-4">
                  <div className="flex min-w-0 flex-col items-start gap-1.5 text-sm">
                    <div>
                      <p className="font-medium">{w.companyName}</p>
                      <Note text={w.notes} />
                    </div>
                    <SiteLink url={w.websiteUrl} />
                    <StatusBadge status={w.status} />
                    <div className="mt-0.5">
                      <p className="text-xs text-muted-foreground">Hostinger renewal</p>
                      <Renewal date={w.hostingRenewalDate} today={today} />
                    </div>
                  </div>
                  {actionsFor(w)}
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    {["Company", "Website", "Status", "Hostinger renewal", ""].map((h, i) => (
                      <th key={i} className="px-4 py-2.5 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {websites.map((w) => (
                    <tr key={w.id} className="border-b border-border/50 align-top last:border-0">
                      <td className="min-w-40 px-4 py-3">
                        <p className="font-medium">{w.companyName}</p>
                        <Note text={w.notes} />
                      </td>
                      <td className="min-w-52 px-4 py-3">
                        <SiteLink url={w.websiteUrl} />
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={w.status} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Renewal date={w.hostingRenewalDate} today={today} />
                      </td>
                      <td className="px-4 py-3 text-right">{actionsFor(w)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {open && <WebsiteDialog website={open.website} customStatuses={customStatuses} onClose={() => setOpen(null)} onSaved={load} />}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(v) => !v && setDeleteTarget(null)}
        title="Delete this website?"
        description={deleteTarget ? `"${deleteTarget.companyName}" will be permanently deleted from the list.` : ""}
        onConfirm={() => (deleteTarget ? remove(deleteTarget) : undefined)}
      />
    </div>
  );
}
