"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dropdown } from "@/components/ui/dropdown";
import { Dialog, DialogContent, DialogHeader, DialogBody, DialogFooter, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/components/providers/toast-provider";
import {
  TEMPLATE_CATEGORIES,
  TEMPLATE_LANGUAGES,
  TEMPLATE_LIMITS,
  TEMPLATE_STARTERS,
  bodyVariables,
  emptyTemplateDraft,
  previewTemplateBody,
  templateDraftProblems,
  toTemplateName,
  type TemplateCategory,
  type TemplateDraft,
} from "@/lib/whatsapp-templates-core";

interface Template {
  name: string;
  language: string;
  category: string | null;
  status: string;
  body: string;
  headerText: string | null;
  footer: string | null;
  buttons: string[];
}

const STATUS_BADGE: Record<string, { label: string; variant: "success" | "warning" | "destructive" | "secondary" }> = {
  APPROVED: { label: "Approved", variant: "success" },
  PENDING: { label: "Waiting for Meta", variant: "warning" },
  IN_APPEAL: { label: "In appeal", variant: "warning" },
  REJECTED: { label: "Rejected", variant: "destructive" },
  PAUSED: { label: "Paused", variant: "secondary" },
  DISABLED: { label: "Disabled", variant: "destructive" },
};

/**
 * Every WhatsApp template on Aina Tech's number and Meta's verdict, and a
 * form to create one and submit it to Meta without leaving the CRM.
 */
export function WhatsAppTemplates({ canCreate }: { canCreate: boolean }) {
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/whatsapp/templates?all=1").catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!res?.ok) {
      setError(data?.error ?? "Couldn't load templates.");
      return;
    }
    setError(null);
    setTemplates(Array.isArray(data.templates) ? data.templates : []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Outside 24 hours of a customer&apos;s last message, WhatsApp only lets you send a template Meta has approved. Approval usually takes a
          few minutes.
        </p>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={load}>
            Refresh
          </Button>
          {canCreate && (
            <Button size="sm" onClick={() => setCreating(true)}>
              New template
            </Button>
          )}
        </div>
      </div>

      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : templates === null ? (
        <p className="text-sm text-muted-foreground">Loading templates…</p>
      ) : templates.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            No templates yet.{canCreate ? " Create one, or start from the blueprint's ready-made ones." : ""}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {templates.map((t) => {
            const badge = STATUS_BADGE[t.status] ?? { label: t.status, variant: "secondary" as const };
            return (
              <Card key={`${t.name}-${t.language}`}>
                <CardContent className="flex flex-col gap-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">{t.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {t.category ? t.category.charAt(0) + t.category.slice(1).toLowerCase() : ""} · {t.language}
                      </p>
                    </div>
                    <Badge variant={badge.variant}>{badge.label}</Badge>
                  </div>
                  {t.headerText && <p className="text-sm font-semibold">{t.headerText}</p>}
                  <p className="whitespace-pre-wrap text-sm text-muted-foreground">{t.body}</p>
                  {t.footer && <p className="text-xs text-muted-foreground">{t.footer}</p>}
                  {t.buttons.length > 0 && <p className="text-xs text-muted-foreground">Buttons: {t.buttons.join(" · ")}</p>}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {canCreate && (
        <NewTemplateDialog
          open={creating}
          existing={new Set((templates ?? []).map((t) => t.name))}
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            load();
          }}
        />
      )}
    </div>
  );
}

const BLANK = "__blank__";

function NewTemplateDialog({
  open,
  existing,
  onClose,
  onCreated,
}: {
  open: boolean;
  existing: Set<string>;
  onClose: () => void;
  onCreated: () => void;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState<TemplateDraft>(emptyTemplateDraft);
  const [starter, setStarter] = useState(BLANK);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(emptyTemplateDraft());
      setStarter(BLANK);
    }
  }, [open]);

  const vars = bodyVariables(draft.body);
  const problems = templateDraftProblems(draft);
  const nameTaken = existing.has(draft.name);

  function set<K extends keyof TemplateDraft>(key: K, value: TemplateDraft[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
  }

  function pickStarter(value: string) {
    setStarter(value);
    const s = TEMPLATE_STARTERS.find((x) => x.draft.name === value);
    setDraft(s ? structuredClone(s.draft) : emptyTemplateDraft());
  }

  function addBlank() {
    set("body", `${draft.body}${draft.body && !draft.body.endsWith(" ") ? " " : ""}{{${vars.length + 1}}}`);
  }

  function setButton(i: number, patch: Partial<TemplateDraft["buttons"][number]>) {
    set(
      "buttons",
      draft.buttons.map((b, j) => (j === i ? { ...b, ...patch } : b))
    );
  }

  async function submit() {
    setBusy(true);
    try {
      const res = await fetch("/api/whatsapp/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error("Template not submitted", data.error);
        return;
      }
      toast.success("Sent to Meta for approval", `${draft.name}: usually approved within a few minutes`);
      onCreated();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>New WhatsApp template</DialogTitle>
          <DialogDescription>It goes to Meta for approval and can be sent once approved.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label>Start from</Label>
              <Dropdown
                value={starter}
                onChange={pickStarter}
                options={[
                  { value: BLANK, label: "A blank template" },
                  ...TEMPLATE_STARTERS.map((s) => ({
                    value: s.draft.name,
                    label: `${s.stage}: ${s.draft.name}${existing.has(s.draft.name) ? " (already created)" : ""}`,
                  })),
                ]}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5 sm:col-span-3">
                <Label htmlFor="tpl-name">Name</Label>
                <Input
                  id="tpl-name"
                  value={draft.name}
                  placeholder="e.g. aina_welcome"
                  onChange={(e) => set("name", e.target.value)}
                  onBlur={() => set("name", toTemplateName(draft.name))}
                />
                {nameTaken && <p className="text-xs text-destructive">A template with this name already exists. Pick another name.</p>}
              </div>
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label>Category</Label>
                <Dropdown
                  value={draft.category}
                  onChange={(v) => set("category", v as TemplateCategory)}
                  options={TEMPLATE_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>Language</Label>
                <Dropdown value={draft.language} onChange={(v) => set("language", v)} options={TEMPLATE_LANGUAGES.map((l) => ({ value: l.value, label: l.label }))} />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tpl-header">Header (optional)</Label>
              <Input id="tpl-header" value={draft.headerText} maxLength={TEMPLATE_LIMITS.header} onChange={(e) => set("headerText", e.target.value)} />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="tpl-body">Message</Label>
                <Button type="button" size="sm" variant="outline" onClick={addBlank}>
                  Add a blank {`{{${vars.length + 1}}}`}
                </Button>
              </div>
              <Textarea id="tpl-body" rows={5} value={draft.body} maxLength={TEMPLATE_LIMITS.body} onChange={(e) => set("body", e.target.value)} />
              <p className="text-xs text-muted-foreground">
                Blanks like {"{{1}}"} are filled in when you send it, usually with the customer&apos;s name first. {draft.body.length}/
                {TEMPLATE_LIMITS.body}
              </p>
            </div>

            {vars.length > 0 && (
              <div className="flex flex-col gap-2">
                <Label>Sample values for Meta&apos;s review</Label>
                {vars.map((n, i) => (
                  <div key={n} className="grid grid-cols-[60px_1fr] items-center gap-2">
                    <span className="text-xs text-muted-foreground">{`{{${n}}}`}</span>
                    <Input
                      value={draft.bodyExamples[i] ?? ""}
                      maxLength={200}
                      onChange={(e) => {
                        const next = [...draft.bodyExamples];
                        next[i] = e.target.value;
                        set("bodyExamples", next);
                      }}
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tpl-footer">Footer (optional)</Label>
              <Input id="tpl-footer" value={draft.footer} maxLength={TEMPLATE_LIMITS.footer} onChange={(e) => set("footer", e.target.value)} />
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label>Buttons (optional, up to {TEMPLATE_LIMITS.buttons})</Label>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={draft.buttons.length >= TEMPLATE_LIMITS.buttons}
                    onClick={() => set("buttons", [...draft.buttons, { type: "QUICK_REPLY", text: "" }])}
                  >
                    Add reply button
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={draft.buttons.length >= TEMPLATE_LIMITS.buttons}
                    onClick={() => set("buttons", [...draft.buttons, { type: "URL", text: "", url: "https://" }])}
                  >
                    Add link button
                  </Button>
                </div>
              </div>
              {draft.buttons.map((b, i) => (
                <div key={i} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <Input value={b.text} placeholder="Button label" maxLength={TEMPLATE_LIMITS.buttonText} onChange={(e) => setButton(i, { text: e.target.value })} />
                  {b.type === "URL" ? (
                    <Input value={b.url ?? ""} placeholder="https://…" onChange={(e) => setButton(i, { url: e.target.value })} />
                  ) : (
                    <span className="self-center text-xs text-muted-foreground">Reply button</span>
                  )}
                  <Button type="button" size="sm" variant="outline" onClick={() => set("buttons", draft.buttons.filter((_, j) => j !== i))}>
                    Remove
                  </Button>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label>Preview</Label>
              <div className="rounded-md bg-accent/40 p-3">
                <div className="max-w-sm rounded-lg bg-background p-3 text-sm shadow-sm">
                  {draft.headerText.trim() && <p className="mb-1 font-semibold">{draft.headerText}</p>}
                  <p className="whitespace-pre-wrap">{previewTemplateBody(draft.body, draft.bodyExamples) || "Your message"}</p>
                  {draft.footer.trim() && <p className="mt-1 text-xs text-muted-foreground">{draft.footer}</p>}
                  {draft.buttons.length > 0 && (
                    <div className="mt-2 flex flex-col gap-1 border-t border-border pt-2">
                      {draft.buttons.map((b, i) => (
                        <p key={i} className="text-center text-xs font-medium text-teal-text">
                          {b.text || "Button"}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {problems.length > 0 && (
              <ul className="list-disc pl-5 text-xs text-muted-foreground">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
          </div>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={busy || problems.length > 0 || nameTaken} onClick={submit}>
            {busy ? "Submitting…" : "Submit to Meta"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
