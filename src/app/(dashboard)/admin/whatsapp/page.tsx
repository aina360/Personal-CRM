"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Dropdown } from "@/components/ui/dropdown";
import { SkeletonForm } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/providers/toast-provider";

interface Template {
  name: string;
  language: string;
  body: string;
  variableCount: number;
}

interface Settings {
  connected: boolean;
  hasWebhookSecret: boolean;
  accountEmail: string | null;
  accountName: string | null;
  requiredAccount: string;
  webhookUrl: string | null;
  welcomeTemplate: string | null;
  welcomeTemplateVars: string[];
  varFields: { key: string; label: string }[];
  templates: Template[];
  templatesError: string | null;
}

const OFF = "__off__";

/**
 * Connects Aina Tech's own WhatsApp (through Vartify) to the CRM. One token for
 * the whole company, from Aina Tech's Vartify account only.
 */
export default function WhatsAppSettingsPage() {
  const toast = useToast();
  const [s, setS] = useState<Settings | null>(null);
  const [apiToken, setApiToken] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [welcome, setWelcome] = useState(OFF);
  const [welcomeVars, setWelcomeVars] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  function apply(next: Settings) {
    setS(next);
    setWelcome(next.welcomeTemplate ?? OFF);
    setWelcomeVars(next.welcomeTemplateVars);
  }

  useEffect(() => {
    fetch("/api/whatsapp-settings")
      .then((r) => r.json())
      .then(apply)
      .catch(() => toast.error("Couldn't load WhatsApp settings"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save(body: Record<string, unknown>, success: string) {
    setSaving(true);
    try {
      const res = await fetch("/api/whatsapp-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error("Not saved", data.error);
        return;
      }
      apply(data as Settings);
      setApiToken("");
      setWebhookSecret("");
      toast.success(success);
    } finally {
      setSaving(false);
    }
  }

  const welcomeTemplate = s?.templates.find((t) => t.name === welcome);

  function pickWelcome(name: string) {
    setWelcome(name);
    const t = s?.templates.find((x) => x.name === name);
    setWelcomeVars(Array.from({ length: t?.variableCount ?? 0 }, (_, i) => (i === 0 ? "name" : "")));
  }

  async function copyWebhookUrl() {
    if (!s?.webhookUrl) return;
    await navigator.clipboard.writeText(s.webhookUrl).catch(() => {});
    toast.success("Webhook URL copied");
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold">WhatsApp Settings</h1>
        <p className="text-sm text-muted-foreground">
          Aina Tech&apos;s own WhatsApp number, through Vartify. Only {s?.requiredAccount ?? "Aina Tech's Vartify account"} can be connected.
        </p>
      </div>

      <Card className="w-full">
        <CardContent className="flex flex-col gap-4 p-6">
          {!s ? (
            <SkeletonForm fields={3} />
          ) : (
            <>
              <div>
                <h2 className="text-sm font-semibold">1. Connect</h2>
                {s.connected ? (
                  <p className="text-sm text-muted-foreground">
                    Connected to the Vartify account <span className="font-medium text-foreground">{s.accountEmail ?? "(unknown)"}</span>
                    {s.accountName ? ` (${s.accountName})` : ""}.
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Sign in to Vartify as Aina Tech, open Settings → API Tokens → Create token, tick contacts:read, contacts:write,
                    messages:write and conversations:read, and paste it here. It&apos;s shown once in Vartify, and stored encrypted here.
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="vartify-token">Vartify API token</Label>
                <Input
                  id="vartify-token"
                  type="password"
                  autoComplete="new-password"
                  placeholder={s.connected ? "•••••••• (unchanged — paste a new one to replace it)" : "Paste the token"}
                  value={apiToken}
                  onChange={(e) => setApiToken(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={saving || !apiToken.trim()} onClick={() => save({ apiToken }, "WhatsApp connected")}>
                  {saving ? "Checking…" : s.connected ? "Replace token" : "Connect"}
                </Button>
                {s.connected && (
                  <Button size="sm" variant="outline" disabled={saving} onClick={() => setConfirmDisconnect(true)}>
                    Disconnect
                  </Button>
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {s?.connected && (
        <Card className="w-full">
          <CardContent className="flex flex-col gap-4 p-6">
            <div>
              <h2 className="text-sm font-semibold">2. Receive replies</h2>
              <p className="text-sm text-muted-foreground">
                In Vartify (signed in as Aina Tech) open Settings → Webhooks, add the URL below for the <code>message.received</code> event,
                and paste the secret Vartify shows. Then whoever owns a lead is notified when that lead replies on WhatsApp.
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Webhook URL</Label>
              {s.webhookUrl ? (
                <div className="flex gap-2">
                  <Input readOnly value={s.webhookUrl} />
                  <Button size="sm" variant="outline" onClick={copyWebhookUrl}>
                    Copy
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Set the app&apos;s public address under Admin → Settings first.</p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="vartify-secret">Webhook secret</Label>
              <Input
                id="vartify-secret"
                type="password"
                autoComplete="new-password"
                placeholder={s.hasWebhookSecret ? "•••••••• (unchanged)" : "Paste the secret from Vartify"}
                value={webhookSecret}
                onChange={(e) => setWebhookSecret(e.target.value)}
              />
              {!s.hasWebhookSecret && <p className="text-xs text-muted-foreground">Until a secret is saved, replies aren&apos;t received.</p>}
            </div>
            <Button
              size="sm"
              className="self-start"
              disabled={saving || !webhookSecret.trim()}
              onClick={() => save({ webhookSecret }, "Webhook secret saved")}
            >
              Save secret
            </Button>
          </CardContent>
        </Card>
      )}

      {s?.connected && (
        <Card className="w-full">
          <CardContent className="flex flex-col gap-4 p-6">
            <div>
              <h2 className="text-sm font-semibold">3. Automation: welcome every new lead</h2>
              <p className="text-sm text-muted-foreground">
                When a lead with a phone number is added — by hand or from a form — the CRM sends this approved template from Aina
                Tech&apos;s number. A lead missing a field the template needs is skipped. Each send is noted in the lead&apos;s activity.
              </p>
            </div>
            {s.templatesError ? (
              <p className="text-sm text-destructive">{s.templatesError}</p>
            ) : (
              <>
                <Dropdown
                  value={welcome}
                  onChange={pickWelcome}
                  options={[{ value: OFF, label: "Off — don't send anything" }, ...s.templates.map((t) => ({ value: t.name, label: `${t.name} (${t.language})` }))]}
                />
                {s.templates.length === 0 && (
                  <p className="text-xs text-muted-foreground">No approved templates in Vartify yet. Create one there and wait for Meta to approve it.</p>
                )}
                {welcomeTemplate && (
                  <>
                    <p className="whitespace-pre-wrap rounded-md bg-accent/50 p-2 text-xs text-muted-foreground">{welcomeTemplate.body}</p>
                    {welcomeVars.map((v, i) => (
                      <div key={`${welcome}-${i}`} className="grid grid-cols-[60px_1fr] items-center gap-2">
                        <Label className="text-xs text-muted-foreground">{`{{${i + 1}}}`}</Label>
                        <Dropdown
                          value={v}
                          placeholder="Choose a lead field"
                          onChange={(next) => setWelcomeVars((prev) => prev.map((x, j) => (j === i ? next : x)))}
                          options={s.varFields.map((f) => ({ value: f.key, label: f.label }))}
                        />
                      </div>
                    ))}
                  </>
                )}
                <Button
                  size="sm"
                  className="self-start"
                  disabled={saving || (welcome !== OFF && welcomeVars.some((v) => !v))}
                  onClick={() =>
                    save(
                      welcome === OFF ? { welcomeTemplate: null } : { welcomeTemplate: welcome, welcomeTemplateVars: welcomeVars },
                      welcome === OFF ? "Welcome message turned off" : "Welcome message saved"
                    )
                  }
                >
                  Save automation
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        open={confirmDisconnect}
        onOpenChange={setConfirmDisconnect}
        title="Disconnect WhatsApp?"
        description="The CRM will stop sending and reading WhatsApp, and the welcome automation turns off. The saved token and webhook secret are removed; Vartify itself is not changed."
        onConfirm={() => save({ disconnect: true }, "WhatsApp disconnected")}
      />
    </div>
  );
}
