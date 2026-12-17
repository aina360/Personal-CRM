"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dropdown } from "@/components/ui/dropdown";
import { useSocket } from "@/components/providers/socket-provider";
import { useToast } from "@/components/providers/toast-provider";
import { ChatComposer, ChatThread, formatChatTime, type ChatMessage, type ChatSendBody, type ChatTemplate } from "@/components/whatsapp/chat-parts";
import { WhatsAppTemplates } from "@/components/whatsapp/whatsapp-templates";
import { leadProductOptions } from "@/lib/lead-products";
import { cn } from "@/lib/utils";
import type { WhatsAppAccess } from "@/lib/whatsapp-access";

interface InboxLead {
  id: string;
  name: string;
  status: string;
  product: string | null;
  assignee: string | null;
}

interface Conversation {
  id: number;
  phone: string | null;
  contactName: string | null;
  windowOpen: boolean;
  lastMessageAt: string | null;
  unreadCount: number;
  lastMessage: { body: string | null; direction: "in" | "out"; sentAt: string | null } | null;
  lead: InboxLead | null;
}

type Filter = "all" | "unread" | "unreplied";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "unread", label: "Unread" },
  { value: "unreplied", label: "Needs a reply" },
];

const STATUS_LABEL: Record<string, string> = {
  NEW: "New",
  CONTACTED: "Contacted",
  MEETING: "Meeting",
  QUALIFIED: "Qualified",
  PROPOSAL_SENT: "Proposal sent",
  NEGOTIATION: "Negotiation",
  WON: "Won",
  LOST: "Lost",
};

function displayName(c: { contactName: string | null; phone: string | null; lead?: InboxLead | null }) {
  return c.lead?.name || c.contactName || c.phone || "Unknown";
}

/**
 * Aina Tech's WhatsApp inside the CRM: every chat on the business number,
 * and the templates Meta has to approve before they can be sent. Chats are
 * read live from Vartify; a new message reloads the list for everyone who has
 * the page open (the "whatsapp_message" socket event).
 */
export function WhatsAppInbox({ access }: { access: WhatsAppAccess }) {
  const [tab, setTab] = useState<"chats" | "templates">("chats");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">WhatsApp</h1>
          <p className="text-sm text-muted-foreground">Aina Tech&apos;s WhatsApp number: every chat, and the templates you send outside 24 hours.</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant={tab === "chats" ? "default" : "outline"} onClick={() => setTab("chats")}>
            Chats
          </Button>
          <Button size="sm" variant={tab === "templates" ? "default" : "outline"} onClick={() => setTab("templates")}>
            Templates
          </Button>
        </div>
      </div>
      {tab === "chats" ? <Chats canReply={access.canReply} /> : <WhatsAppTemplates canCreate={access.canCreateTemplates} />}
    </div>
  );
}

function Chats({ canReply }: { canReply: boolean }) {
  const toast = useToast();
  const { socket } = useSocket();
  const [connected, setConnected] = useState(true);
  const [list, setList] = useState<Conversation[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [thread, setThread] = useState<{ conversation: Conversation; messages: ChatMessage[] } | null>(null);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [templates, setTemplates] = useState<ChatTemplate[] | null>(null);
  const selectedRef = useRef<number | null>(null);
  selectedRef.current = selectedId;

  const loadList = useCallback(
    async (cursor?: string) => {
      const params = new URLSearchParams();
      if (query) params.set("q", query);
      if (filter !== "all") params.set("filter", filter);
      if (cursor) params.set("cursor", cursor);
      const res = await fetch(`/api/whatsapp/conversations?${params}`).catch(() => null);
      const data = await res?.json().catch(() => null);
      if (!res?.ok) {
        setListError(data?.error ?? "Couldn't load chats.");
        return;
      }
      setListError(null);
      setConnected(data.connected !== false);
      setNextCursor(data.nextCursor ?? null);
      setList((prev) => (cursor ? [...(prev ?? []), ...data.conversations] : data.conversations));
    },
    [query, filter]
  );

  const loadThread = useCallback(async (id: number) => {
    const res = await fetch(`/api/whatsapp/conversations/${id}`).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (selectedRef.current !== id) return;
    if (!res?.ok) {
      setThreadError(data?.error ?? "Couldn't load this chat.");
      return;
    }
    setThreadError(null);
    setThread(data);
    setList((prev) => prev?.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c)) ?? prev);
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  // Search as you type, without a request per keystroke.
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 400);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    fetch("/api/whatsapp/templates")
      .then((r) => r.json())
      .then((d) => setTemplates(Array.isArray(d.templates) ? d.templates : []))
      .catch(() => setTemplates([]));
  }, []);

  useEffect(() => {
    if (!socket) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onMessage = (payload: { conversationId?: number }) => {
      // Several events can arrive together (a message, then its read receipt); reload once.
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        loadList();
        if (payload?.conversationId && payload.conversationId === selectedRef.current) loadThread(payload.conversationId);
      }, 500);
    };
    socket.on("whatsapp_message", onMessage);
    return () => {
      socket.off("whatsapp_message", onMessage);
      if (timer) clearTimeout(timer);
    };
  }, [socket, loadList, loadThread]);

  function open(id: number) {
    setSelectedId(id);
    setThread(null);
    setThreadError(null);
    loadThread(id);
  }

  async function send(body: ChatSendBody) {
    if (!selectedId) return false;
    const res = await fetch(`/api/whatsapp/conversations/${selectedId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error("WhatsApp not sent", result.error);
      return false;
    }
    await loadThread(selectedId);
    loadList();
    return true;
  }

  if (!connected) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">
          WhatsApp isn&apos;t connected yet. An Admin can connect it under Admin → WhatsApp Settings.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid min-h-[70vh] grid-cols-1 gap-4 lg:grid-cols-[340px_1fr]">
      <Card className="flex flex-col overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-border p-3">
          <Input placeholder="Search name or number" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="flex gap-1.5">
            {FILTERS.map((f) => (
              <Button key={f.value} size="sm" variant={filter === f.value ? "default" : "outline"} onClick={() => setFilter(f.value)}>
                {f.label}
              </Button>
            ))}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {listError ? (
            <p className="p-4 text-sm text-destructive">{listError}</p>
          ) : list === null ? (
            <p className="p-4 text-sm text-muted-foreground">Loading chats…</p>
          ) : list.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">No chats here.</p>
          ) : (
            list.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => open(c.id)}
                className={cn(
                  "flex w-full flex-col gap-0.5 border-b border-border px-3 py-2.5 text-left transition-colors hover:bg-accent",
                  selectedId === c.id && "bg-accent"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={cn("truncate text-sm", c.unreadCount > 0 ? "font-semibold" : "font-medium")}>{displayName(c)}</span>
                  <span className="shrink-0 text-[11px] text-muted-foreground">{formatChatTime(c.lastMessage?.sentAt ?? c.lastMessageAt)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs text-muted-foreground">
                    {c.lastMessage?.direction === "out" ? "You: " : ""}
                    {c.lastMessage?.body || "—"}
                  </span>
                  {c.unreadCount > 0 && <Badge variant="success">{c.unreadCount}</Badge>}
                </div>
                {c.lead ? (
                  <span className="text-[11px] text-teal-text">Lead · {STATUS_LABEL[c.lead.status] ?? c.lead.status}</span>
                ) : (
                  <span className="text-[11px] text-muted-foreground">Not a lead</span>
                )}
              </button>
            ))
          )}
          {nextCursor && (
            <div className="p-3">
              <Button size="sm" variant="outline" className="w-full" onClick={() => loadList(nextCursor)}>
                Load more
              </Button>
            </div>
          )}
        </div>
      </Card>

      <Card className="flex flex-col">
        <CardContent className="flex flex-1 flex-col gap-4 p-4">
          {!selectedId ? (
            <p className="m-auto text-sm text-muted-foreground">Choose a chat to read and reply.</p>
          ) : threadError ? (
            <p className="text-sm text-destructive">{threadError}</p>
          ) : !thread ? (
            <p className="text-sm text-muted-foreground">Loading chat…</p>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{displayName(thread.conversation)}</p>
                  <p className="text-xs text-muted-foreground">{thread.conversation.phone}</p>
                </div>
                {thread.conversation.lead ? (
                  <div className="text-right text-xs text-muted-foreground">
                    <p>
                      Lead: <span className="font-medium text-foreground">{thread.conversation.lead.name}</span>
                    </p>
                    <p>
                      {STATUS_LABEL[thread.conversation.lead.status] ?? thread.conversation.lead.status}
                      {thread.conversation.lead.product ? ` · ${thread.conversation.lead.product}` : ""}
                      {thread.conversation.lead.assignee ? ` · ${thread.conversation.lead.assignee}` : " · Unassigned"}
                    </p>
                  </div>
                ) : (
                  <AddAsLead conversation={thread.conversation} onAdded={() => loadThread(thread.conversation.id)} />
                )}
              </div>
              <ChatThread messages={thread.messages} className="min-h-48 flex-1 lg:max-h-[50vh]" />
              {canReply ? (
                <ChatComposer
                  key={thread.conversation.id}
                  windowOpen={thread.conversation.windowOpen}
                  contactName={displayName(thread.conversation)}
                  templates={templates}
                  onSend={send}
                />
              ) : (
                <p className="text-xs text-muted-foreground">You can read chats but not reply. An Admin can give you WhatsApp Update access.</p>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Turns a chat from a number that isn't a lead yet into one, without sending the welcome messages. */
function AddAsLead({ conversation, onAdded }: { conversation: Conversation; onAdded: () => void }) {
  const toast = useToast();
  const [product, setProduct] = useState("");
  const [busy, setBusy] = useState(false);

  async function add() {
    setBusy(true);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: conversation.contactName || conversation.phone,
          phone: conversation.phone,
          source: "WhatsApp",
          product: product || null,
          skipWelcome: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error("Lead not added", data.error);
        return;
      }
      toast.success("Added to Leads", conversation.contactName ?? conversation.phone ?? undefined);
      onAdded();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <Dropdown size="sm" value={product} onChange={setProduct} placeholder="Product" options={leadProductOptions()} className="w-44" />
      <Button size="sm" variant="outline" disabled={busy} onClick={add}>
        {busy ? "Adding…" : "Add as lead"}
      </Button>
    </div>
  );
}
