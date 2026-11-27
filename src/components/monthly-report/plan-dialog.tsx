"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogHeader, DialogBody, DialogFooter, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Dropdown } from "@/components/ui/dropdown";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TimePicker } from "@/components/ui/time-picker";
import { useToast } from "@/components/providers/toast-provider";
import { REPORT_PLATFORMS, REPORT_TYPES, SERVICE_STATUSES, WEEKDAYS, type ReportType } from "@/lib/monthly-report";
import type { ContentPlan, ReportClient } from "@/components/monthly-report/types";

const EMPTY: ContentPlan = { startDate: null, weeklyPattern: {}, postingTime: "10:00", platforms: ["INSTAGRAM"], editDueDaysBefore: 1, serviceStatus: "ACTIVE" };

/** A client's content plan: what a month is generated from. */
export function PlanDialog({ client, onClose, onSaved }: { client: ReportClient; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [plan, setPlan] = useState<ContentPlan>(client.plan ?? EMPTY);
  const [saving, setSaving] = useState(false);
  const readOnly = !client.canUpdate;
  const set = <K extends keyof ContentPlan>(key: K, value: ContentPlan[K]) => setPlan((p) => ({ ...p, [key]: value }));
  const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/monthly-report/plan/${client.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(plan),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return toast.error("Couldn't save the plan", data.error);
      toast.success("Content plan saved", client.name);
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && !saving && onClose()}>
      <DialogContent size="lg">
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>Content plan · {client.name}</DialogTitle>
            <DialogDescription>Used to create each month&apos;s content and to pre-fill new entries.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label>Start date</Label>
                  <DatePicker value={plan.startDate ?? ""} onChange={(v) => set("startDate", v || null)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Service status</Label>
                  <Dropdown value={plan.serviceStatus} disabled={readOnly} options={[...SERVICE_STATUSES]} onChange={(v) => set("serviceStatus", v as ContentPlan["serviceStatus"])} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Default posting time</Label>
                  <TimePicker value={plan.postingTime ?? ""} disabled={readOnly} onChange={(v) => set("postingTime", v || null)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Edit due (days before posting)</Label>
                  <Input type="number" min={0} max={30} value={plan.editDueDaysBefore} onChange={(e) => set("editDueDaysBefore", Math.min(30, Math.max(0, Math.floor(Number(e.target.value) || 0))))} />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <Label>Platforms</Label>
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                  {REPORT_PLATFORMS.map((o) => (
                    <label key={o.value} className="flex cursor-pointer items-center gap-2 text-sm">
                      <Checkbox checked={plan.platforms.includes(o.value)} aria-label={o.label} onChange={() => !readOnly && set("platforms", toggle(plan.platforms, o.value))} />
                      {o.label}
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <Label>Weekly pattern</Label>
                {WEEKDAYS.map((w) => {
                  const picked: ReportType[] = plan.weeklyPattern[String(w.day)] ?? [];
                  return (
                    <div key={w.day} className="flex flex-wrap items-center gap-2">
                      <span className="w-24 text-sm text-muted-foreground">{w.label}</span>
                      {REPORT_TYPES.map((t) => {
                        const on = picked.includes(t.value);
                        return (
                          <button
                            key={t.value}
                            type="button"
                            aria-pressed={on}
                            onClick={() => set("weeklyPattern", { ...plan.weeklyPattern, [String(w.day)]: toggle(picked, t.value) })}
                            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors disabled:opacity-60 ${
                              on ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:bg-primary/5"
                            }`}
                          >
                            {t.label}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </fieldset>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              {readOnly ? "Close" : "Cancel"}
            </Button>
            {!readOnly && (
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : "Save plan"}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
