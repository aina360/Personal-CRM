"use client";

import { useCallback, useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogBody, DialogFooter, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dropdown } from "@/components/ui/dropdown";
import { useToast } from "@/components/providers/toast-provider";
import {
  ATTACHMENT_REQUIRED_CODES,
  fillPlaceholders,
  suggestedTemplateCode,
  unfilledPlaceholders,
  whatsappNumber,
  whatsappUrl,
  type MessageTemplate,
} from "@/lib/message-templates";

interface TemplateData {
  templates: (MessageTemplate & { edited: boolean })[];
  senderName: string;
  canEdit: boolean;
  mailConfigured: boolean;
  /** Aina Tech's WhatsApp is connected through Vartify, so the CRM can send itself. */
  whatsappConnected: boolean;
}

interface MessageLead {
  id: string;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  status: string;
}

/**
 * Pick one of the SOP messages, finish the blanks, then send it by email from
 * the CRM or open it ready-typed in WhatsApp. Admins can also change the saved
 * wording here.
 */
export function SendMessageDialog({
  open,
  lead,
  onClose,
  onSent,
}: {
  open: boolean;
  lead: MessageLead;
  onClose: () => void;
  onSent: () => void;
}) {
  const toast = useToast();
  const [data, setData] = useState<TemplateData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [code, setCode] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [editingTemplate, setEditingTemplate] = useState(false);
  const [busy, setBusy] = useState(false);

  /** Puts a template into the editor — filled in for this lead, or raw when editing the saved wording. */
  const show = useCallback(
    (from: TemplateData, nextCode: string, raw: boolean) => {
      const template = from.templates.find((t) => t.code === nextCode);
      if (!template) return;
      const values = { Name: lead.name, "Firm name": lead.company, "Your name": from.senderName };
      setCode(nextCode);
      setSubject(raw ? template.subject : fillPlaceholders(template.subject, values));
      setBody(raw ? template.body : fillPlaceholders(template.body, values));
      setEditingTemplate(raw);
      setFile(null);
    },
    [lead.name, lead.company]
  );

  const load = useCallback(async () => {
    const res = await fetch("/api/message-templates").catch(() => null);
    if (!res?.ok) {
      setLoadFailed(true);
      return null;
    }
    const next = (await res.json()) as TemplateData;
    setLoadFailed(false);
    setData(next);
    return next;
  }, []);

  useEffect(() => {
    if (!open) return;
    load().then((next) => next && show(next, suggestedTemplateCode(lead.status), false));
    // Only on opening: reloading the lead after a send must not wipe the editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lead.id]);

  const number = whatsappNumber(lead.phone);
  const needsFile = ATTACHMENT_REQUIRED_CODES.has(code);
  const leftInMessage = unfilledPlaceholders(body);
  const leftInEmail = unfilledPlaceholders(subject, body);
  const current = data?.templates.find((t) => t.code === code);

  const emailBlocker = !lead.email
    ? "This lead has no email address."
    : !data?.mailConfigured
      ? "Email isn't set up yet — an Admin can add it under Email Settings."
      : needsFile && !file
        ? "Attach the proposal PDF to email this message."
        : null;

  async function record(channel: "email" | "whatsapp") {
    const form = new FormData();
    form.set("code", code);
    form.set("channel", channel);
    form.set("subject", subject);
    form.set("body", body);
    if (channel === "email" && file) form.set("attachment", file);

    setBusy(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}/messages`, { method: "POST", body: form });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(channel === "email" ? "Email not sent" : "Couldn't log the message", result.error);
        return;
      }
      if (channel === "email") toast.success("Email sent", `${code} to ${lead.email}`);
      else toast.success("Opened in WhatsApp", "Press Send there to deliver it.");
      onSent();
    } finally {
      setBusy(false);
    }
  }

  /** Sends through Aina Tech's WhatsApp (Vartify) — only reaches someone who messaged in the last 24 hours. */
  async function sendViaWhatsApp() {
    setBusy(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}/whatsapp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "text", text: body, code, title: current?.title }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error("WhatsApp not sent", result.error);
        return;
      }
      toast.success("Sent on WhatsApp", `${code} to ${lead.name}`);
      onSent();
    } finally {
      setBusy(false);
    }
  }

  function openWhatsApp(to: string | null) {
    // Straight from the click, before any await, or the browser blocks the new tab.
    window.open(whatsappUrl(to, body), "_blank", "noopener,noreferrer");
    record("whatsapp");
  }

  async function saveTemplate(method: "PUT" | "DELETE") {
    setBusy(true);
    try {
      const res = await fetch(`/api/message-templates/${code}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: method === "PUT" ? JSON.stringify({ subject, body }) : undefined,
      });
      if (!res.ok) {
        const result = await res.json().catch(() => ({}));
        toast.error("Couldn't save the wording", result.error);
        return;
      }
      toast.success(method === "PUT" ? "Wording saved" : "Back to the SOP wording", code);
      const next = await load();
      if (next) show(next, code, false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{editingTemplate ? `Edit saved wording — ${code}` : "Send message"}</DialogTitle>
          <DialogDescription>
            {editingTemplate
              ? "Changes what everyone starts from. Keep the [brackets] where details differ per client."
              : `${lead.name} · ${lead.phone ?? "no phone"} · ${lead.email ?? "no email"}`}
          </DialogDescription>
        </DialogHeader>

        <DialogBody>
          {!data ? (
            <p className="text-sm text-muted-foreground">{loadFailed ? "Couldn't load the messages. Close and try again." : "Loading messages…"}</p>
          ) : (
            <div className="flex flex-col gap-4">
              {!editingTemplate && (
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs text-muted-foreground">Message</Label>
                  <Dropdown
                    value={code}
                    onChange={(v) => show(data, v, false)}
                    options={data.templates.map((t) => ({ value: t.code, label: `${t.code} · ${t.title}` }))}
                  />
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="message-subject" className="text-xs text-muted-foreground">
                  Email subject
                </Label>
                <Input id="message-subject" value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="message-body" className="text-xs text-muted-foreground">
                  Message text
                </Label>
                <Textarea id="message-body" value={body} maxLength={5000} rows={12} onChange={(e) => setBody(e.target.value)} />
              </div>

              {!editingTemplate && (
                <>
                  {leftInEmail.length > 0 && (
                    <p className="text-xs text-destructive">Replace {leftInEmail.join(", ")} before sending.</p>
                  )}
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="message-attachment" className="text-xs text-muted-foreground">
                      PDF for the email (up to 5 MB){needsFile ? " — required for this message" : ", optional"}
                    </Label>
                    <Input
                      // Remounts per message, so a file chosen for one can't ride along with another.
                      key={code}
                      id="message-attachment"
                      type="file"
                      accept="application/pdf,.pdf"
                      onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                    />
                    <p className="text-xs text-muted-foreground">WhatsApp can&apos;t be given a file from here — attach it inside WhatsApp.</p>
                  </div>
                  {!number && <p className="text-xs text-muted-foreground">Add a valid phone number to the lead to message them on WhatsApp.</p>}
                  {number && data.whatsappConnected && (
                    <p className="text-xs text-muted-foreground">
                      &ldquo;Send on WhatsApp&rdquo; goes out from Aina Tech&apos;s number right away, but only if {lead.name} messaged in the last 24
                      hours. Otherwise use a template from WhatsApp chat.
                    </p>
                  )}
                  {emailBlocker && <p className="text-xs text-muted-foreground">{emailBlocker}</p>}
                </>
              )}

              {data.canEdit && !editingTemplate && (
                <button
                  type="button"
                  className="self-start text-xs text-muted-foreground underline hover:text-foreground"
                  onClick={() => show(data, code, true)}
                >
                  Edit the saved wording for {code}
                </button>
              )}
            </div>
          )}
        </DialogBody>

        {data && (
          <DialogFooter>
            {editingTemplate ? (
              <>
                {current?.edited && (
                  <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => saveTemplate("DELETE")}>
                    Reset to SOP wording
                  </Button>
                )}
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => show(data, code, false)}>
                  Cancel
                </Button>
                <Button type="button" size="sm" disabled={busy || !subject.trim() || !body.trim()} onClick={() => saveTemplate("PUT")}>
                  Save wording
                </Button>
              </>
            ) : (
              <>
                <Button type="button" size="sm" variant="outline" disabled={busy || !body.trim() || leftInMessage.length > 0} onClick={() => openWhatsApp(null)}>
                  Pick a WhatsApp chat or group
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy || !number || !body.trim() || leftInMessage.length > 0}
                  onClick={() => openWhatsApp(number)}
                >
                  Open in WhatsApp
                </Button>
                {data.whatsappConnected && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy || !number || !body.trim() || leftInMessage.length > 0}
                    onClick={sendViaWhatsApp}
                  >
                    Send on WhatsApp
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || !!emailBlocker || !subject.trim() || !body.trim() || leftInEmail.length > 0}
                  onClick={() => record("email")}
                >
                  Send email
                </Button>
              </>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
