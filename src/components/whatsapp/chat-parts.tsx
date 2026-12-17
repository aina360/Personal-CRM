"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dropdown } from "@/components/ui/dropdown";
import { cn } from "@/lib/utils";

/**
 * The pieces of a WhatsApp chat shared by a lead's chat dialog and the
 * WhatsApp inbox: the message thread, and the reply box that switches to an
 * approved template outside WhatsApp's 24-hour window.
 */

export interface ChatMessage {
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

export interface ChatTemplate {
  name: string;
  language: string;
  body: string;
  variableCount: number;
}

export type ChatSendBody =
  | { kind: "text"; text: string }
  | { kind: "template"; templateName: string; templateLanguage?: string; templateVars: string[] };

export function formatChatTime(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

const STATUS_TICK: Record<string, string> = { queued: "🕓", sent: "✓", delivered: "✓✓", read: "✓✓ read", failed: "Failed" };

export function ChatThread({ messages, className }: { messages: ChatMessage[]; className?: string }) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const lastId = messages.at(-1)?.id;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [lastId]);

  return (
    <div className={cn("flex flex-col gap-2 overflow-y-auto rounded-md border border-border bg-accent/30 p-3", className)}>
      {messages.length === 0 && <p className="m-auto text-xs text-muted-foreground">No WhatsApp messages with this number yet.</p>}
      {messages.map((m) => (
        <div
          key={m.id}
          className={cn("max-w-[80%] rounded-lg px-3 py-2 text-sm", m.direction === "in" ? "self-start bg-background" : "self-end bg-emerald-500/15")}
        >
          {m.templateName && <p className="mb-1 text-[11px] text-muted-foreground">Template: {m.templateName}</p>}
          <p className="whitespace-pre-wrap break-words">
            {m.body || (m.hasMedia ? `📎 ${m.type}` : <span className="text-muted-foreground">(no text)</span>)}
          </p>
          {m.hasMedia && m.body && <p className="text-[11px] text-muted-foreground">📎 {m.type}: open it in Vartify</p>}
          <p className="mt-1 text-right text-[11px] text-muted-foreground">
            {m.direction === "out" && m.senderName ? `${m.senderName} · ` : ""}
            {formatChatTime(m.sentAt)}
            {m.direction === "out" && m.status ? ` · ${STATUS_TICK[m.status] ?? m.status}` : ""}
          </p>
          {m.error && <p className="text-[11px] text-destructive">{m.error}</p>}
        </div>
      ))}
      <div ref={bottomRef} />
    </div>
  );
}

/**
 * Typed message while the customer has written in the last 24 hours,
 * otherwise an approved template with its blanks filled in. `onSend` resolves
 * true when it went, which clears the typed text.
 */
export function ChatComposer({
  windowOpen,
  contactName,
  templates,
  onSend,
}: {
  windowOpen: boolean;
  contactName: string;
  templates: ChatTemplate[] | null;
  onSend: (body: ChatSendBody) => Promise<boolean>;
}) {
  const [mode, setMode] = useState<"text" | "template">(windowOpen ? "text" : "template");
  const [text, setText] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [vars, setVars] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setMode(windowOpen ? "text" : "template");
  }, [windowOpen]);

  const template = templates?.find((t) => t.name === templateName);

  function pickTemplate(name: string) {
    const t = templates?.find((x) => x.name === name);
    setTemplateName(name);
    // {{1}} is usually the customer's name; start it filled in.
    setVars(Array.from({ length: t?.variableCount ?? 0 }, (_, i) => (i === 0 ? contactName : "")));
  }

  function preview() {
    if (!template) return "";
    return template.body.replace(/\{\{\s*(\d+)\s*\}\}/g, (m, n) => vars[Number(n) - 1]?.trim() || m);
  }

  const canSend =
    !busy && (mode === "text" ? windowOpen && !!text.trim() : !!template && vars.length === template.variableCount && vars.every((v) => v.trim()));

  async function send() {
    setBusy(true);
    try {
      const ok = await onSend(
        mode === "text"
          ? { kind: "text", text }
          : { kind: "template", templateName, templateLanguage: template?.language, templateVars: vars.map((v) => v.trim()) }
      );
      if (ok) setText("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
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
          {contactName} hasn&apos;t messaged in the last 24 hours, so WhatsApp only allows an approved template right now. A typed message works
          again once they reply.
        </p>
      )}

      {mode === "text" ? (
        <Textarea value={text} maxLength={4096} rows={3} placeholder="Type a message…" onChange={(e) => setText(e.target.value)} />
      ) : templates === null ? (
        <p className="text-sm text-muted-foreground">Loading templates…</p>
      ) : templates.length === 0 ? (
        <p className="text-sm text-muted-foreground">No approved templates yet. Create one under WhatsApp → Templates and wait for Meta to approve it.</p>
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
                  <Input value={v} maxLength={1024} onChange={(e) => setVars((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))} />
                </div>
              ))}
              <p className="whitespace-pre-wrap rounded-md bg-accent/50 p-2 text-xs text-muted-foreground">{preview()}</p>
            </>
          )}
        </div>
      )}

      <Button type="button" size="sm" className="self-end" disabled={!canSend} onClick={send}>
        {busy ? "Sending…" : "Send on WhatsApp"}
      </Button>
    </div>
  );
}
