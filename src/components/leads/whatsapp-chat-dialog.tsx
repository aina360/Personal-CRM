"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogBody, DialogFooter, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dropdown } from "@/components/ui/dropdown";
import { useToast } from "@/components/providers/toast-provider";
import { cn } from "@/lib/utils";

interface ChatMessage {
  id: number;
  direction: "in" | "out";
  type: string;
  body: string | null;
  status: string | null;
  senderName: string | null;
  sentAt: string | null;
  hasMedia: boolean;
  error: string | null;
  templateName: string | null;
}

interface ChatData {
  connected: boolean;
  phone?: string | null;
  conversation?: { id: number; windowOpen: boolean; lastInboundAt: string | null } | null;
  messages?: ChatMessage[];
}

interface Template {
  name: string;
  language: string;
  body: string;
  variableCount: number;
}

function formatTime(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

const STATUS_TICK: Record<string, string> = { queued: "🕓", sent: "✓", delivered: "✓✓", read: "✓✓ read", failed: "Failed" };

/**
 * The lead's WhatsApp chat with Aina Tech's business number (through Vartify).
 * Free-form text only goes through while the customer messaged in the last 24
 * hours; outside that window — including the very first message — WhatsApp
 * only allows an approved template, so the composer switches to one.
 */
export function WhatsAppChatDialog({
  open,
  lead,
  onClose,
  onSent,
}: {
  open: boolean;
  lead: { id: string; name: string; phone: string | null };
  onClose: () => void;
  onSent: () => void;
}) {
  const toast = useToast();
  const [chat, setChat] = useState<ChatData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [mode, setMode] = useState<"text" | "template">("template");
  const [text, setText] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [vars, setVars] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/leads/${lead.id}/whatsapp`).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!res?.ok) {
      setLoadError(data?.error ?? "Couldn't load the WhatsApp chat.");
      return;
    }
    setLoadError(null);
    setChat(data as ChatData);
    setMode((data as ChatData).conversation?.windowOpen ? "text" : "template");
  }, [lead.id]);

  useEffect(() => {
    if (!open) return;
    setChat(null);
    setLoadError(null);
    load();
    fetch("/api/whatsapp/templates")
      .then((r) => r.json())
      .then((d) => setTemplates(Array.isArray(d.templates) ? d.templates : []))
      .catch(() => setTemplates([]));
  }, [open, load]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [chat?.messages?.length]);

  const template = templates?.find((t) => t.name === templateName);
  const windowOpen = !!chat?.conversation?.windowOpen;

  function pickTemplate(name: string) {
    const t = templates?.find((x) => x.name === name);
    setTemplateName(name);
    // {{1}} is usually the customer's name; start it filled in.
    setVars(Array.from({ length: t?.variableCount ?? 0 }, (_, i) => (i === 0 ? lead.name : "")));
  }

  function preview() {
    if (!template) return "";
    return template.body.replace(/\{\{\s*(\d+)\s*\}\}/g, (m, n) => vars[Number(n) - 1]?.trim() || m);
  }

  async function send() {
    const body =
      mode === "text"
        ? { kind: "text", text }
        : { kind: "template", templateName, templateLanguage: template?.language, templateVars: vars.map((v) => v.trim()) };
    setBusy(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}/whatsapp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error("WhatsApp not sent", result.error);
        return;
      }
      toast.success("Sent on WhatsApp", `To ${lead.name}`);
      setText("");
      onSent();
      await load();
    } finally {
      setBusy(false);
    }
  }

  const canSend =
    !busy &&
    !!chat?.phone &&
    (mode === "text" ? !!text.trim() : !!template && vars.length === template.variableCount && vars.every((v) => v.trim()));

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>WhatsApp · {lead.name}</DialogTitle>
          <DialogDescription>
            {chat?.phone ?? lead.phone ?? "No phone number"} · from Aina Tech&apos;s WhatsApp number
          </DialogDescription>
        </DialogHeader>

        <DialogBody>
          {loadError ? (
            <p className="text-sm text-destructive">{loadError}</p>
          ) : !chat ? (
            <p className="text-sm text-muted-foreground">Loading chat…</p>
          ) : !chat.connected ? (
            <p className="text-sm text-muted-foreground">WhatsApp isn&apos;t connected yet — an Admin can connect it under WhatsApp Settings.</p>
          ) : !chat.phone ? (
            <p className="text-sm text-muted-foreground">Add a valid phone number to this lead to message them on WhatsApp.</p>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex max-h-80 min-h-32 flex-col gap-2 overflow-y-auto rounded-md border border-border bg-accent/30 p-3">
                {(chat.messages ?? []).length === 0 && (
                  <p className="m-auto text-xs text-muted-foreground">No WhatsApp messages with this number yet.</p>
                )}
                {(chat.messages ?? []).map((m) => (
                  <div
                    key={m.id}
                    className={cn(
                      "max-w-[80%] rounded-lg px-3 py-2 text-sm",
                      m.direction === "in" ? "self-start bg-background" : "self-end bg-emerald-500/15"
                    )}
                  >
                    {m.templateName && <p className="mb-1 text-[11px] text-muted-foreground">Template: {m.templateName}</p>}
                    <p className="whitespace-pre-wrap break-words">
                      {m.body || (m.hasMedia ? `📎 ${m.type}` : <span className="text-muted-foreground">(no text)</span>)}
                    </p>
                    {m.hasMedia && m.body && <p className="text-[11px] text-muted-foreground">📎 {m.type} — open it in Vartify</p>}
                    <p className="mt-1 text-right text-[11px] text-muted-foreground">
                      {m.direction === "out" && m.senderName ? `${m.senderName} · ` : ""}
                      {formatTime(m.sentAt)}
                      {m.direction === "out" && m.status ? ` · ${STATUS_TICK[m.status] ?? m.status}` : ""}
                    </p>
                    {m.error && <p className="text-[11px] text-destructive">{m.error}</p>}
                  </div>
                ))}
                <div ref={bottomRef} />
              </div>

              <div className="flex gap-2">
                <Button type="button" size="sm" variant={mode === "text" ? "default" : "outline"} disabled={!windowOpen} onClick={() => setMode("text")}>
                  Message
                </Button>
                <Button type="button" size="sm" variant={mode === "template" ? "default" : "outline"} onClick={() => setMode("template")}>
                  Template
                </Button>
              </div>
              {!windowOpen && (
                <p className="text-xs text-muted-foreground">
                  {lead.name} hasn&apos;t messaged in the last 24 hours, so WhatsApp only allows an approved template right now. A typed message
                  works again once they reply.
                </p>
              )}

              {mode === "text" ? (
                <Textarea value={text} maxLength={4096} rows={4} placeholder="Type a message…" onChange={(e) => setText(e.target.value)} />
              ) : templates === null ? (
                <p className="text-sm text-muted-foreground">Loading templates…</p>
              ) : templates.length === 0 ? (
                <p className="text-sm text-muted-foreground">No approved templates in Vartify yet. Create one in Vartify and wait for Meta to approve it.</p>
              ) : (
                <div className="flex flex-col gap-3">
                  <Dropdown
                    value={templateName}
                    onChange={pickTemplate}
                    placeholder="Choose a template"
                    options={templates.map((t) => ({ value: t.name, label: `${t.name} (${t.language})` }))}
                  />
                  {template && (
                    <>
                      {vars.map((v, i) => (
                        <div key={`${templateName}-${i}`} className="flex flex-col gap-1">
                          <Label className="text-xs text-muted-foreground">{`{{${i + 1}}}`}</Label>
                          <Input
                            value={v}
                            maxLength={1024}
                            onChange={(e) => setVars((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
                          />
                        </div>
                      ))}
                      <p className="whitespace-pre-wrap rounded-md bg-accent/50 p-2 text-xs text-muted-foreground">{preview()}</p>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </DialogBody>

        {chat?.connected && chat.phone && (
          <DialogFooter>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => load()}>
              Refresh
            </Button>
            <Button type="button" size="sm" disabled={!canSend} onClick={send}>
              {busy ? "Sending…" : "Send on WhatsApp"}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
