"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogBody, DialogFooter, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dropdown } from "@/components/ui/dropdown";
import { DateTimePicker } from "@/components/ui/date-time-picker";
import { useToast } from "@/components/providers/toast-provider";
import { userOptionLabel } from "@/lib/user-display";
import { leadProductOptions } from "@/lib/lead-products";
import {
  LOST_REASONS,
  TRANSITION_FIELDS,
  stageLabel,
  transitionMissing,
  type BlueprintKey,
  type BlueprintLeadValues,
  type Transition,
  type TransitionField,
} from "@/lib/lead-blueprint-core";
import type { AssignableUser } from "./types";

export interface TransitionLead extends BlueprintLeadValues {
  id: string;
  name: string;
  status: string;
}

/** What the lead update answered, for the caller's own follow-ups (stage message notice, handover). */
export type MoveResult = { stageMessageAt?: string | null; needsHandover?: boolean; convertedClientId?: string | null };

/**
 * One Blueprint move on a lead (Zoho's "During"): asks for the fields the
 * move requires, its note and its checklist, then moves the lead.
 */
export function TransitionDialog({
  open,
  lead,
  journeyKey,
  move,
  assignableUsers,
  onClose,
  onMoved,
}: {
  open: boolean;
  lead: TransitionLead;
  journeyKey: BlueprintKey;
  move: Transition;
  assignableUsers: AssignableUser[];
  onClose: () => void;
  onMoved: (result: MoveResult) => void;
}) {
  const toast = useToast();
  const [values, setValues] = useState<BlueprintLeadValues>(lead);
  const [note, setNote] = useState("");
  const [checked, setChecked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setValues(lead);
    setNote("");
    setChecked([]);
    // Reset when it opens for a lead and move, not on every parent render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lead.id, move.id]);

  const missing = transitionMissing(move, values, { note, checked });

  function set<K extends TransitionField>(key: K, value: BlueprintLeadValues[K]) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  async function submit() {
    setBusy(true);
    try {
      const changed: Record<string, unknown> = {};
      for (const f of move.fields) {
        const v = values[f];
        const before = lead[f];
        const norm = (x: unknown) => (x instanceof Date ? x.toISOString() : x ?? null);
        if (norm(v) !== norm(before)) changed[f] = norm(v);
      }
      const res = await fetch(`/api/leads/${lead.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...changed, status: move.to, ...(note.trim() && { transitionNote: note.trim() }), checklist: checked }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error("Not moved", data.error);
        return;
      }
      toast.success(`${lead.name}: ${stageLabel(journeyKey, move.to)}`, move.name);
      onMoved(data as MoveResult);
    } finally {
      setBusy(false);
    }
  }

  function field(f: TransitionField) {
    const label = TRANSITION_FIELDS.find((x) => x.key === f)?.label ?? f;
    let input: React.ReactNode;
    switch (f) {
      case "product":
        input = <Dropdown value={values.product ?? ""} onChange={(v) => set("product", v)} placeholder="Choose the product" options={leadProductOptions(lead.product)} />;
        break;
      case "lostReason":
        input = (
          <Dropdown value={values.lostReason ?? ""} onChange={(v) => set("lostReason", v)} placeholder="Why was it lost?" options={LOST_REASONS.map((r) => ({ value: r.value, label: r.label }))} />
        );
        break;
      case "assignedToId":
        input = (
          <Dropdown
            value={values.assignedToId ?? ""}
            onChange={(v) => set("assignedToId", v)}
            placeholder="Choose a person"
            options={assignableUsers.map((u) => ({ value: u.id, label: userOptionLabel(u), avatarDataUrl: u.avatarDataUrl, showAvatar: true }))}
          />
        );
        break;
      case "meetingDate":
        input = (
          <DateTimePicker
            value={values.meetingDate ? new Date(values.meetingDate) : null}
            onChange={(d) => set("meetingDate", d.toISOString())}
            placeholder="Pick the meeting date"
          />
        );
        break;
      default:
        input = <Input value={(values[f] as string | null) ?? ""} onChange={(e) => set(f, e.target.value)} />;
    }
    return (
      <div key={f} className="flex flex-col gap-1.5">
        <Label>{label}</Label>
        {input}
      </div>
    );
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{move.name}</DialogTitle>
          <DialogDescription>
            {lead.name}: {stageLabel(journeyKey, move.from)} → {stageLabel(journeyKey, move.to)}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className="flex flex-col gap-4">
            {move.fields.map(field)}
            {(move.noteRequired || move.notePrompt) && (
              <div className="flex flex-col gap-1.5">
                <Label>
                  {move.notePrompt || "Note"}
                  {!move.noteRequired && <span className="text-muted-foreground"> (optional)</span>}
                </Label>
                <Textarea rows={3} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
              </div>
            )}
            {move.checklist.length > 0 && (
              <div className="flex flex-col gap-2">
                <Label>Before you move it</Label>
                {move.checklist.map((item) => (
                  <label key={item} className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={checked.includes(item)}
                      onChange={(e) => setChecked((c) => (e.target.checked ? [...c, item] : c.filter((x) => x !== item)))}
                    />
                    {item}
                  </label>
                ))}
              </div>
            )}
            {move.fields.length === 0 && !move.noteRequired && !move.notePrompt && move.checklist.length === 0 && (
              <p className="text-sm text-muted-foreground">Nothing else is needed for this move.</p>
            )}
          </div>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={busy || missing.length > 0} onClick={submit}>
            {busy ? "Moving…" : move.name}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
