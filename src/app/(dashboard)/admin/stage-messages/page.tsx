"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dropdown } from "@/components/ui/dropdown";
import { SkeletonForm } from "@/components/ui/skeleton";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { useToast } from "@/components/providers/toast-provider";
import { STAGE_MESSAGE_DELAY_MINUTES, type StageVar, type StageVarField } from "@/lib/stage-messages-core";

interface Stage {
  status: string;
  label: string;
  hint: string;
  suggestedTemplate: string | null;
  saved: boolean;
  whatsappTemplate: string | null;
  whatsappLang: string | null;
  whatsappVars: StageVar[];
  emailEnabled: boolean;
  emailSubject: string;
  emailBody: string;
}

interface Snapshot {
  mailConfigured: boolean;
  whatsappConnected: boolean;
  fields: { key: StageVarField; label: string }[];
  stages: Stage[];
}

interface Template {
  name: string;
  language: string;
  body: string;
  variableCount: number;
}

const NONE = "__none__";
const FIXED_TEXT = "__text__";

/**
 * Admin → Stage messages: what a lead is sent automatically when it moves
 * into each stage (blueprint step 2) — an approved WhatsApp template, an
 * email, or both.
 */
export default function StageMessagesPage() {
  const toast = useToast();
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [templates, setTemplates] = useState<Template[] | null>(null);

  useEffect(() => {
    fetch("/api/stage-messages")
      .then((r) => r.json())
      .then(setSnap)
      .catch(() => toast.error("Couldn't load stage messages"));
    fetch("/api/whatsapp/templates")
      .then((r) => r.json())
      .then((d) => setTemplates(Array.isArray(d.templates) ? d.templates : []))
      .catch(() => setTemplates([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold">Stage Messages</h1>
        <p className="text-sm text-muted-foreground">
          What a lead is sent automatically when it moves into a stage: a WhatsApp template, an email, or both. They go out{" "}
          {STAGE_MESSAGE_DELAY_MINUTES} minutes after the change, so a lead moved by mistake can be moved back first, and only between 10 am
          and 7 pm IST (later changes wait for the next morning). Each lead gets each stage&apos;s message once. New leads get the welcome
          set under WhatsApp and Email Settings.
        </p>
      </div>

      {!snap ? (
        <SkeletonForm fields={4} />
      ) : (
        <>
          {!snap.whatsappConnected && (
            <p className="text-sm text-muted-foreground">WhatsApp isn&apos;t connected, so only emails can be set up. Connect it under WhatsApp Settings.</p>
          )}
          {!snap.mailConfigured && <p className="text-sm text-destructive">Email isn&apos;t set up yet, so no stage email can be sent. Fill in Email Settings first.</p>}
          {snap.stages.map((stage) => (
            <StageCard key={stage.status} stage={stage} fields={snap.fields} templates={templates} onSaved={setSnap} />
          ))}
        </>
      )}
    </div>
  );
}

function StageCard({
  stage,
  fields,
  templates,
  onSaved,
}: {
  stage: Stage;
  fields: Snapshot["fields"];
  templates: Template[] | null;
  onSaved: (s: Snapshot) => void;
}) {
  const toast = useToast();
  const [template, setTemplate] = useState(stage.whatsappTemplate ?? NONE);
  const [vars, setVars] = useState<StageVar[]>(stage.whatsappVars);
  const [emailEnabled, setEmailEnabled] = useState(stage.emailEnabled);
  const [subject, setSubject] = useState(stage.emailSubject);
  const [body, setBody] = useState(stage.emailBody);
  const [saving, setSaving] = useState(false);

  const chosen = templates?.find((t) => t.name === template) ?? null;
  const suggestedAvailable = !!stage.suggestedTemplate && !!templates?.some((t) => t.name === stage.suggestedTemplate);
  const active = template !== NONE || emailEnabled;

  function pickTemplate(name: string) {
    setTemplate(name);
    const t = templates?.find((x) => x.name === name);
    // Keep what was already chosen for each blank; new blanks start as the lead's first name.
    setVars((prev) => Array.from({ length: t?.variableCount ?? 0 }, (_, i) => prev[i] ?? { field: "firstName" }));
  }

  function setVar(i: number, value: string) {
    setVars((prev) => prev.map((v, j) => (j !== i ? v : value === FIXED_TEXT ? { text: "text" in v ? v.text : "" } : { field: value as StageVarField })));
  }

  function preview() {
    if (!chosen) return "";
    return chosen.body.replace(/\{\{\s*(\d+)\s*\}\}/g, (m, n) => {
      const v = vars[Number(n) - 1];
      if (!v) return m;
      return "text" in v ? v.text || m : `[${fields.find((f) => f.key === v.field)?.label ?? v.field}]`;
    });
  }

  async function save() {
    setSaving(true);
    try {
      const res = await fetch("/api/stage-messages", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: stage.status,
          whatsappTemplate: template === NONE ? null : template,
          whatsappLang: chosen?.language ?? null,
          whatsappVars: template === NONE ? [] : vars,
          emailEnabled,
          emailSubject: subject,
          emailBody: body,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error("Not saved", data.error);
        return;
      }
      onSaved(data as Snapshot);
      toast.success(`${stage.label} saved`, active ? "Leads moving into this stage now get this message." : "Nothing is sent for this stage.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="w-full">
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold">{stage.label}</h2>
            <p className="text-sm text-muted-foreground">{stage.hint}</p>
          </div>
          <Badge variant={stage.saved && (stage.whatsappTemplate || stage.emailEnabled) ? "success" : "secondary"}>
            {stage.saved && (stage.whatsappTemplate || stage.emailEnabled) ? "On" : "Off"}
          </Badge>
        </div>

        <div className="flex flex-col gap-2">
          <Label>WhatsApp template</Label>
          {templates === null ? (
            <p className="text-sm text-muted-foreground">Loading templates…</p>
          ) : (
            <Dropdown
              value={template}
              onChange={pickTemplate}
              options={[
                { value: NONE, label: "Don't send a WhatsApp" },
                ...templates.map((t) => ({ value: t.name, label: `${t.name} (${t.language})` })),
              ]}
            />
          )}
          {stage.suggestedTemplate && template === NONE && (
            <p className="text-xs text-muted-foreground">
              The blueprint uses <code>{stage.suggestedTemplate}</code> here.{" "}
              {suggestedAvailable ? (
                <button type="button" className="text-teal-text underline" onClick={() => pickTemplate(stage.suggestedTemplate!)}>
                  Use it
                </button>
              ) : (
                "Create it under WhatsApp → Templates and wait for Meta to approve it."
              )}
            </p>
          )}
          {chosen && (
            <>
              {vars.map((v, i) => (
                <div key={i} className="grid grid-cols-1 gap-2 sm:grid-cols-[60px_1fr_1fr] sm:items-center">
                  <span className="text-xs text-muted-foreground">{`{{${i + 1}}}`}</span>
                  <Dropdown
                    value={"text" in v ? FIXED_TEXT : v.field}
                    onChange={(value) => setVar(i, value)}
                    options={[...fields.map((f) => ({ value: f.key, label: f.label })), { value: FIXED_TEXT, label: "Fixed text (same for every lead)" }]}
                  />
                  {"text" in v && (
                    <Input
                      value={v.text}
                      maxLength={1024}
                      placeholder="e.g. the onboarding form link"
                      onChange={(e) => setVars((prev) => prev.map((x, j) => (j === i ? { text: e.target.value } : x)))}
                    />
                  )}
                </div>
              ))}
              <p className="whitespace-pre-wrap rounded-md bg-accent/50 p-2 text-xs text-muted-foreground">{preview()}</p>
              <p className="text-xs text-muted-foreground">
                If a blank comes out empty for a lead (no meeting date, say), the WhatsApp isn&apos;t sent and the lead&apos;s activity says why.
              </p>
            </>
          )}
        </div>

        <div className="flex flex-col gap-3 border-t border-border pt-4">
          <div className="flex items-center justify-between gap-4">
            <Label>Email</Label>
            <ToggleSwitch checked={emailEnabled} onChange={setEmailEnabled} label="Send an email" />
          </div>
          {(emailEnabled || subject || body) && (
            <>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`subject-${stage.status}`}>Subject</Label>
                <Input id={`subject-${stage.status}`} value={subject} maxLength={255} onChange={(e) => setSubject(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`body-${stage.status}`}>Message</Label>
                <Textarea id={`body-${stage.status}`} rows={8} value={body} onChange={(e) => setBody(e.target.value)} />
                <p className="text-xs text-muted-foreground">
                  You can use:{" "}
                  {fields.map((f, i) => (
                    <span key={f.key}>
                      {i > 0 && ", "}
                      <code>{`{${f.key}}`}</code> ({f.label})
                    </span>
                  ))}
                  . Replies go to the lead&apos;s assigned person.
                </p>
              </div>
            </>
          )}
        </div>

        <Button
          className="self-start"
          disabled={saving || (emailEnabled && (!subject.trim() || !body.trim())) || (template !== NONE && !chosen)}
          onClick={save}
        >
          {saving ? "Saving..." : `Save ${stage.label}`}
        </Button>
      </CardContent>
    </Card>
  );
}
