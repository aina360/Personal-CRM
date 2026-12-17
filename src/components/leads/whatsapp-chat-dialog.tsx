"use client";

import { useCallback, useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogBody, DialogFooter, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/providers/toast-provider";
import { ChatComposer, ChatThread, type ChatMessage, type ChatSendBody, type ChatTemplate } from "@/components/whatsapp/chat-parts";

interface ChatData {
  connected: boolean;
  phone?: string | null;
  conversation?: { id: number; windowOpen: boolean; lastInboundAt: string | null } | null;
  messages?: ChatMessage[];
}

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
  const [templates, setTemplates] = useState<ChatTemplate[] | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/leads/${lead.id}/whatsapp`).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!res?.ok) {
      setLoadError(data?.error ?? "Couldn't load the WhatsApp chat.");
      return;
    }
    setLoadError(null);
    setChat(data as ChatData);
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

  async function send(body: ChatSendBody) {
    const res = await fetch(`/api/leads/${lead.id}/whatsapp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error("WhatsApp not sent", result.error);
      return false;
    }
    toast.success("Sent on WhatsApp", `To ${lead.name}`);
    onSent();
    await load();
    return true;
  }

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
              <ChatThread messages={chat.messages ?? []} className="max-h-80 min-h-32" />
              <ChatComposer windowOpen={!!chat.conversation?.windowOpen} contactName={lead.name} templates={templates} onSend={send} />
            </div>
          )}
        </DialogBody>

        {chat?.connected && chat.phone && (
          <DialogFooter>
            <Button type="button" size="sm" variant="outline" onClick={() => load()}>
              Refresh
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
