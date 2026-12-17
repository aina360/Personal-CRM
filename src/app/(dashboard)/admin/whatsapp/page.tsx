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
  welcomeByProduct: Record<string, { template: string; language: string | null; vars: string[] }>;
  products: string[];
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
  const [saving, setSaving] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  function apply(next: Settings) {
    setS(next);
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
                When a lead with a phone number is added — by hand or from a form — the CRM sends an approved template from Aina
                Tech&apos;s number: its product&apos;s own if one is set below, otherwise the default. A lead missing a field the
                template needs is skipped. Each send is noted in the lead&apos;s activity.
              </p>
            </div>
            {s.templatesError ? (
              <p className="text-sm text-destructive">{s.templatesError}</p>
            ) : (
              <>
                {s.templates.length === 0 && (
                  <p className="text-xs text-muted-foreground">No approved templates in Vartify yet. Create one there and wait for Meta to approve it.</p>
                )}
                <WelcomeRow
                  key={`default-${s.welcomeTemplate}-${s.welcomeTemplateVars.join()}`}
                  title="Default"
                  hint="For leads with no product, and for products that don't have their own template below."
                  offLabel="Off — don't send anything"
                  saved={s.welcomeTemplate ? { template: s.welcomeTemplate, vars: s.welcomeTemplateVars } : null}
                  templates={s.templates}
                  varFields={s.varFields}
                  saving={saving}
                  onSave={(body) => save(body, body.welcomeTemplate ? "Default welcome saved" : "Default welcome turned off")}
                />
                {s.products.map((product) => {
                  const saved = s.welcomeByProduct[product] ?? null;
                  return (
                    <WelcomeRow
                      key={`${product}-${saved?.template}-${saved?.vars.join()}`}
                      title={product}
                      offLabel="Use the default"
                      saved={saved}
                      templates={s.templates}
                      varFields={s.varFields}
                      saving={saving}
                      onSave={(body) =>
                        save(
                          { ...body, welcomeProduct: product },
                          body.welcomeTemplate ? `${product} welcome saved` : `${product} now uses the default welcome`
                        )
                      }
                    />
                  );
                })}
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

/**
 * One welcome choice — the default or one product's — with its own Save, so
 * changing one product's template never touches another's.
 */
function WelcomeRow({
  title,
  hint,
  offLabel,
  saved,
  templates,
  varFields,
  saving,
  onSave,
}: {
  title: string;
  hint?: string;
  offLabel: string;
  saved: { template: string; vars: string[] } | null;
  templates: Template[];
  varFields: { key: string; label: string }[];
  saving: boolean;
  onSave: (body: { welcomeTemplate: string | null; welcomeTemplateVars?: string[] }) => void;
}) {
  const [name, setName] = useState(saved?.template ?? OFF);
  const [vars, setVars] = useState<string[]>(saved?.vars ?? []);
  const template = templates.find((t) => t.name === name);
  const changed = name !== (saved?.template ?? OFF) || vars.join() !== (saved?.vars ?? []).join();

  function pick(next: string) {
    setName(next);
    const t = templates.find((x) => x.name === next);
    setVars(Array.from({ length: t?.variableCount ?? 0 }, (_, i) => (i === 0 ? "name" : "")));
  }

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-4">
      <div>
        <p className="text-sm font-medium">{title}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <Dropdown
        value={name}
        onChange={pick}
        options={[{ value: OFF, label: offLabel }, ...templates.map((t) => ({ value: t.name, label: `${t.name} (${t.language})` }))]}
      />
      {template && (
        <>
          <p className="whitespace-pre-wrap rounded-md bg-accent/50 p-2 text-xs text-muted-foreground">{template.body}</p>
          {vars.map((v, i) => (
            <div key={`${name}-${i}`} className="grid grid-cols-[60px_1fr] items-center gap-2">
              <Label className="text-xs text-muted-foreground">{`{{${i + 1}}}`}</Label>
              <Dropdown
                value={v}
                placeholder="Choose a lead field"
                onChange={(next) => setVars((prev) => prev.map((x, j) => (j === i ? next : x)))}
                options={varFields.map((f) => ({ value: f.key, label: f.label }))}
              />
            </div>
          ))}
        </>
      )}
      {changed && (
        <Button
          size="sm"
          className="self-start"
          disabled={saving || (name !== OFF && vars.some((v) => !v))}
          onClick={() => onSave(name === OFF ? { welcomeTemplate: null } : { welcomeTemplate: name, welcomeTemplateVars: vars })}
        >
          Save
        </Button>
      )}
    </div>
  );
}
