"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dropdown } from "@/components/ui/dropdown";
import { SkeletonForm } from "@/components/ui/skeleton";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { useToast } from "@/components/providers/toast-provider";
import { BlueprintDiagram } from "@/components/leads/blueprint-diagram";
import {
  journeyProblems,
  stageLabel,
  type BlueprintKey,
  type BlueprintStatus,
  type Transition,
  type TransitionField,
  type TransitionWho,
} from "@/lib/lead-blueprint-core";

interface JourneyView {
  key: BlueprintKey;
  enabled: boolean;
  transitions: Transition[];
  stages: { value: BlueprintStatus; label: string }[];
  suggested: Transition[];
}

interface Snapshot {
  fields: { key: TransitionField; label: string }[];
  who: { value: TransitionWho; label: string }[];
  journeys: JourneyView[];
}

const journeyName = (key: BlueprintKey) => (key === "default" ? "No product" : key);

/**
 * Admin → Blueprint: each product's lead journey, like Zoho CRM's Blueprint.
 * The stages and the moves between them, and for each move who may make it
 * (Before) and what must be filled in (During). After a move, the stage
 * messages and the Won handover run as usual.
 */
export default function BlueprintPage() {
  const toast = useToast();
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [key, setKey] = useState<BlueprintKey>("default");

  useEffect(() => {
    fetch("/api/lead-blueprints")
      .then((r) => r.json())
      .then(setSnap)
      .catch(() => toast.error("Couldn't load the Blueprint"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const journey = snap?.journeys.find((j) => j.key === key) ?? null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold">Blueprint</h1>
        <p className="text-sm text-muted-foreground">
          The journey a lead takes for each product, like Zoho CRM&apos;s Blueprint. While a journey is on, its leads move only along its arrows:
          the lead shows a button for each move, and the board only accepts those moves. Each move says who may make it and what must be filled
          in first. Admins can still put a lead in any stage. After a move, stage messages and the Won handover run as usual.
        </p>
      </div>

      {!snap || !journey ? (
        <SkeletonForm fields={4} />
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {snap.journeys.map((j) => (
              <Button key={j.key} size="sm" variant={j.key === key ? "default" : "outline"} onClick={() => setKey(j.key)}>
                {journeyName(j.key)}
                {j.enabled && <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-emerald-500" aria-label="on" />}
              </Button>
            ))}
          </div>
          <JourneyEditor key={journey.key} journey={journey} snap={snap} onSaved={setSnap} />
        </>
      )}
    </div>
  );
}

function JourneyEditor({ journey, snap, onSaved }: { journey: JourneyView; snap: Snapshot; onSaved: (s: Snapshot) => void }) {
  const toast = useToast();
  const [enabled, setEnabled] = useState(journey.enabled);
  const [transitions, setTransitions] = useState<Transition[]>(journey.transitions);
  const [selectedId, setSelectedId] = useState<string | null>(journey.transitions[0]?.id ?? null);
  const [saving, setSaving] = useState(false);

  const selected = transitions.find((t) => t.id === selectedId) ?? null;
  const problems = journeyProblems(journey.key, transitions);
  const stageOptions = journey.stages.map((s) => ({ value: s.value, label: s.label }));

  function update(patch: Partial<Transition>) {
    setTransitions((list) => list.map((t) => (t.id === selectedId ? { ...t, ...patch } : t)));
  }

  function addMove() {
    const from = journey.stages[0].value;
    const to = journey.stages[1]?.value ?? from;
    const id = `move-${Date.now().toString(36)}`;
    setTransitions((list) => [...list, { id, name: "New move", from, to, who: "ANYONE", fields: [], noteRequired: false, notePrompt: "", checklist: [] }]);
    setSelectedId(id);
  }

  function removeMove() {
    setTransitions((list) => list.filter((t) => t.id !== selectedId));
    setSelectedId(null);
  }

  async function save() {
    setSaving(true);
    try {
      const res = await fetch("/api/lead-blueprints", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: journey.key, enabled, transitions }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error("Not saved", data.error);
        return;
      }
      onSaved(data as Snapshot);
      toast.success(
        `${journeyName(journey.key)} journey saved`,
        enabled ? "It's on: these leads now follow it." : "It's off: these leads can still be moved to any stage."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-5 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold">{journeyName(journey.key)} journey</h2>
              <Badge variant={journey.enabled ? "success" : "secondary"}>{journey.enabled ? "On" : "Off"}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              {journey.key === "default" ? "For leads that have no product set." : `For ${journey.key} leads.`} Click a move on the diagram to edit it.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <ToggleSwitch checked={enabled} onChange={setEnabled} label="Journey on" />
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setTransitions(journey.suggested);
                setSelectedId(journey.suggested[0]?.id ?? null);
              }}
            >
              Reset to the suggested journey
            </Button>
            <Button size="sm" variant="outline" onClick={addMove}>
              Add a move
            </Button>
            <Button size="sm" disabled={saving || problems.length > 0} onClick={save}>
              {saving ? "Saving…" : "Save journey"}
            </Button>
          </div>
        </div>

        <BlueprintDiagram stages={journey.stages} transitions={transitions} selectedId={selectedId} onSelect={setSelectedId} />

        {problems.length > 0 && (
          <ul className="list-disc pl-5 text-xs text-destructive">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}

        {selected ? (
          <div className="grid grid-cols-1 gap-5 rounded-md border border-border p-4 lg:grid-cols-3">
            <div className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">The move</h3>
              <div className="flex flex-col gap-1.5">
                <Label>Button label</Label>
                <Input value={selected.name} maxLength={60} onChange={(e) => update({ name: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1.5">
                  <Label>From</Label>
                  <Dropdown value={selected.from} onChange={(v) => update({ from: v as BlueprintStatus })} options={stageOptions} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>To</Label>
                  <Dropdown value={selected.to} onChange={(v) => update({ to: v as BlueprintStatus })} options={stageOptions} />
                </div>
              </div>
              <Button size="sm" variant="outline" className="self-start" onClick={removeMove}>
                Remove this move
              </Button>
            </div>

            <div className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Before: who may make it</h3>
              <Dropdown value={selected.who} onChange={(v) => update({ who: v as TransitionWho })} options={snap.who.map((w) => ({ value: w.value, label: w.label }))} />
              <p className="text-xs text-muted-foreground">Admins can always make it.</p>
            </div>

            <div className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">During: what must be filled in</h3>
              <div className="grid grid-cols-2 gap-1.5">
                {snap.fields.map((f) => (
                  <label key={f.key} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={selected.fields.includes(f.key)}
                      onChange={(e) => update({ fields: e.target.checked ? [...selected.fields, f.key] : selected.fields.filter((x) => x !== f.key) })}
                    />
                    {f.label}
                  </label>
                ))}
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={selected.noteRequired} onChange={(e) => update({ noteRequired: e.target.checked })} />
                A note is required
              </label>
              {(selected.noteRequired || selected.notePrompt) && (
                <Input value={selected.notePrompt} maxLength={120} placeholder="The question it answers, e.g. What did they need?" onChange={(e) => update({ notePrompt: e.target.value })} />
              )}
              <div className="flex flex-col gap-1.5">
                <Label>Checklist</Label>
                {selected.checklist.map((item, i) => (
                  <div key={i} className="flex gap-2">
                    <Input
                      value={item}
                      maxLength={200}
                      onChange={(e) => update({ checklist: selected.checklist.map((c, j) => (j === i ? e.target.value : c)) })}
                    />
                    <Button size="sm" variant="outline" onClick={() => update({ checklist: selected.checklist.filter((_, j) => j !== i) })}>
                      ✕
                    </Button>
                  </div>
                ))}
                <Button size="sm" variant="outline" className="self-start" onClick={() => update({ checklist: [...selected.checklist, ""] })}>
                  Add a checklist item
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Click a move on the diagram, or add one.</p>
        )}

        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">All moves as a list ({transitions.length})</summary>
          <ul className="mt-2 flex flex-col gap-1">
            {transitions.map((t) => (
              <li key={t.id}>
                <button type="button" className="text-left hover:underline" onClick={() => setSelectedId(t.id)}>
                  <span className="font-medium">{t.name}</span>: {stageLabel(journey.key, t.from)} → {stageLabel(journey.key, t.to)}
                </button>
              </li>
            ))}
          </ul>
        </details>
      </CardContent>
    </Card>
  );
}
