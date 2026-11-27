"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogHeader, DialogBody, DialogFooter, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Dropdown } from "@/components/ui/dropdown";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TimePicker } from "@/components/ui/time-picker";
import { IconPlus, IconX } from "@/components/icons";
import { useToast } from "@/components/providers/toast-provider";
import { addDaysToKey, POST_METRICS, REPORT_PLATFORMS, REPORT_STATUSES, REPORT_TYPES } from "@/lib/monthly-report";
import type { PostLine, ReportClient, ReportEntry } from "@/components/monthly-report/types";

interface Form {
  clientId: string;
  date: string;
  title: string;
  editDueDate: string;
  postedOn: string;
  postingTime: string;
  pages: string;
  script: string;
  caption: string;
  notes: string;
  posts: PostLine[];
}

const blankLine = (over: Partial<PostLine> = {}): PostLine => ({
  platform: "INSTAGRAM",
  type: "POST",
  status: "IDEA",
  postLink: null,
  views: 0,
  reach: 0,
  likes: 0,
  followers: 0,
  leads: 0,
  ...over,
});

/** A new entry starts from the client's plan: its platforms, posting time and edit-due offset. */
function newForm(client: ReportClient | undefined, date: string): Form {
  const plan = client?.plan;
  return {
    clientId: client?.id ?? "",
    date,
    title: "",
    editDueDate: date ? addDaysToKey(date, -(plan?.editDueDaysBefore ?? 1)) : "",
    postedOn: "",
    postingTime: plan?.postingTime ?? "",
    pages: "",
    script: "",
    caption: "",
    notes: "",
    posts: plan?.platforms.length ? plan.platforms.map((platform) => blankLine({ platform })) : [blankLine()],
  };
}

const fromEntry = (e: ReportEntry): Form => ({
  clientId: e.clientId,
  date: e.date,
  title: e.title,
  editDueDate: e.editDueDate ?? "",
  postedOn: e.postedOn ?? "",
  postingTime: e.postingTime ?? "",
  pages: e.pages === null ? "" : String(e.pages),
  script: e.script ?? "",
  caption: e.caption ?? "",
  notes: e.notes ?? "",
  posts: e.posts.map((p) => ({ ...p })),
});

/** One field of a platform line. Its label shows only in the card layout; desktop has a shared header row. */
function Cell({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className ?? ""}`}>
      <span className="text-xs text-muted-foreground lg:hidden">{label}</span>
      {children}
    </div>
  );
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className ?? ""}`}>
      <Label>{label}</Label>
      {children}
    </div>
  );
}

/** Add, view and edit one dated content entry. Mounted fresh each time it opens, so state never leaks between entries. */
export function EntryDialog({
  entry,
  clients,
  defaultClientId,
  defaultDate,
  onClose,
  onSaved,
}: {
  /** null = new entry. */
  entry: ReportEntry | null;
  clients: ReportClient[];
  defaultClientId: string;
  defaultDate: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<Form>(() =>
    entry ? fromEntry(entry) : newForm(clients.find((c) => c.id === defaultClientId && c.canCreate), defaultDate)
  );
  const [saving, setSaving] = useState(false);

  const current = clients.find((c) => c.id === (entry ? entry.clientId : form.clientId));
  const readOnly = !!entry && !current?.canUpdate;
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setLine = (i: number, over: Partial<PostLine>) => setForm((f) => ({ ...f, posts: f.posts.map((p, j) => (j === i ? { ...p, ...over } : p)) }));

  const clientOptions = clients.filter((c) => (entry ? c.canUpdate || c.id === entry.clientId : c.canCreate)).map((c) => ({ value: c.id, label: c.name }));
  const ready = form.clientId !== "" && form.date !== "" && form.title.trim() !== "" && form.posts.length > 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || readOnly) return;
    setSaving(true);
    try {
      const res = await fetch(entry ? `/api/monthly-report/${entry.id}` : "/api/monthly-report", {
        method: entry ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, pages: form.pages === "" ? null : Number(form.pages) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return toast.error("Couldn't save", data.error);
      toast.success(entry ? "Changes saved" : "Entry added", form.title);
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && !saving && onClose()}>
      <DialogContent size="lg" className="max-w-5xl">
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>{!entry ? "Add content" : readOnly ? "View content" : "Edit content"}</DialogTitle>
            <DialogDescription>
              {entry?.updatedByName ? `Last updated by ${entry.updatedByName}` : "One entry per piece of content, with a line for each platform."}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_11rem_2fr]">
                <Field label="Client">
                  <Dropdown
                    value={form.clientId}
                    placeholder="Select client"
                    options={clientOptions}
                    disabled={readOnly}
                    // Picking a client on a new entry pulls in that client's plan defaults, keeping what's typed.
                    onChange={(id) => {
                      if (entry) return set("clientId", id);
                      const next = newForm(clients.find((c) => c.id === id), form.date);
                      setForm((f) => ({ ...f, clientId: id, editDueDate: next.editDueDate, postingTime: next.postingTime, posts: next.posts }));
                    }}
                  />
                </Field>
                <Field label="Date">
                  <DatePicker value={form.date} clearable={false} onChange={(v) => set("date", v)} />
                </Field>
                <Field label="Content title">
                  <Input value={form.title} maxLength={190} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Birthday wish" />
                </Field>
              </div>

              <div className="flex min-w-0 flex-col gap-2">
                <p className="text-sm font-medium">
                  Posts <span className="font-normal text-muted-foreground">- one line per platform and type</span>
                </p>
                {/* A card per line on phones and tablets; one wide, sideways-scrolling row per line on desktop. */}
                <div className="overflow-x-auto pb-2">
                  <div className="flex flex-col gap-2 lg:w-max">
                    <div className="hidden gap-2 text-xs text-muted-foreground lg:flex">
                      <span className="w-36">Platform</span>
                      <span className="w-32">Type</span>
                      <span className="w-32">Status</span>
                      <span className="w-64">Post link</span>
                      {POST_METRICS.map((m) => (
                        <span key={m.key} className="w-24">
                          {m.label}
                        </span>
                      ))}
                    </div>
                    {form.posts.map((p, i) => (
                      <div key={i} className="grid grid-cols-2 gap-2 rounded-md border border-border p-3 sm:grid-cols-3 lg:flex lg:items-center lg:border-0 lg:p-0">
                        <Cell label="Platform" className="lg:w-36">
                          <Dropdown value={p.platform} disabled={readOnly} options={[...REPORT_PLATFORMS]} onChange={(v) => setLine(i, { platform: v as PostLine["platform"] })} />
                        </Cell>
                        <Cell label="Type" className="lg:w-32">
                          <Dropdown value={p.type} disabled={readOnly} options={[...REPORT_TYPES]} onChange={(v) => setLine(i, { type: v as PostLine["type"] })} />
                        </Cell>
                        <Cell label="Status" className="lg:w-32">
                          <Dropdown value={p.status} disabled={readOnly} options={[...REPORT_STATUSES]} onChange={(v) => setLine(i, { status: v as PostLine["status"] })} />
                        </Cell>
                        <Cell label="Post link" className="col-span-2 sm:col-span-3 lg:w-64">
                          <Input type="url" aria-label="Post link" placeholder="https://..." value={p.postLink ?? ""} onChange={(e) => setLine(i, { postLink: e.target.value || null })} />
                        </Cell>
                        {POST_METRICS.map((m) => (
                          <Cell key={m.key} label={m.label} className="lg:w-24">
                            <Input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              aria-label={m.label}
                              value={p[m.key]}
                              // Selecting on focus means typing replaces the placeholder 0 instead of appending to it.
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => setLine(i, { [m.key]: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                            />
                          </Cell>
                        ))}
                        {!readOnly && (
                          <div className="flex items-end justify-end lg:items-center">
                            <Button type="button" size="icon" variant="ghost" aria-label="Remove platform" disabled={form.posts.length === 1} onClick={() => set("posts", form.posts.filter((_, j) => j !== i))}>
                              <IconX className="h-4 w-4" />
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
                {!readOnly && (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-fit border-dashed"
                    onClick={() => {
                      // Next unused platform, with the same type and status as the line above.
                      const used = new Set(form.posts.map((p) => p.platform));
                      const last = form.posts.at(-1);
                      const platform = REPORT_PLATFORMS.find((o) => !used.has(o.value))?.value ?? "INSTAGRAM";
                      set("posts", [...form.posts, blankLine({ platform, type: last?.type, status: last?.status })]);
                    }}
                  >
                    <IconPlus className="h-4 w-4" />
                    Add platform
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-4">
                <Field label="Edit due date">
                  <DatePicker value={form.editDueDate} onChange={(v) => set("editDueDate", v)} />
                </Field>
                <Field label="Actual posted date">
                  <DatePicker value={form.postedOn} onChange={(v) => set("postedOn", v)} />
                </Field>
                <Field label="Posting time">
                  <TimePicker value={form.postingTime} disabled={readOnly} onChange={(v) => set("postingTime", v)} />
                </Field>
                <Field label="Length / pages">
                  <Input type="number" min={0} max={1000} value={form.pages} onChange={(e) => set("pages", e.target.value)} />
                </Field>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Script">
                  <Textarea rows={3} maxLength={10000} value={form.script} onChange={(e) => set("script", e.target.value)} />
                </Field>
                <Field label="Caption">
                  <Textarea rows={3} maxLength={5000} value={form.caption} onChange={(e) => set("caption", e.target.value)} />
                </Field>
              </div>
              <Field label="Notes">
                <Textarea rows={2} maxLength={3000} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
              </Field>
            </fieldset>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              {readOnly ? "Close" : "Cancel"}
            </Button>
            {!readOnly && (
              <Button type="submit" disabled={!ready || saving}>
                {saving ? "Saving…" : entry ? "Save changes" : "Add content"}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
