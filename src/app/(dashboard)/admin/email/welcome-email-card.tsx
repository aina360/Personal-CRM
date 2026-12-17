"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { SkeletonForm } from "@/components/ui/skeleton";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { useToast } from "@/components/providers/toast-provider";

interface WelcomeEmail {
  enabled: boolean;
  subject: string;
  body: string;
  mailConfigured: boolean;
  placeholders: { key: string; label: string }[];
}

/**
 * Email Settings card for the welcome-email automation: every lead added in
 * Leads with an email address gets this, from the SMTP account above.
 */
export function WelcomeEmailCard() {
  const toast = useToast();
  const [s, setS] = useState<WelcomeEmail | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);

  function apply(next: WelcomeEmail) {
    setS(next);
    setEnabled(next.enabled);
    setSubject(next.subject);
    setBody(next.body);
  }

  useEffect(() => {
    fetch("/api/lead-welcome-email")
      .then((r) => r.json())
      .then(apply)
      .catch(() => toast.error("Couldn't load the welcome email"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save() {
    setSaving(true);
    try {
      const res = await fetch("/api/lead-welcome-email", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled, subject, body }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error("Not saved", data.error);
        return;
      }
      apply(data as WelcomeEmail);
      toast.success(enabled ? "Welcome email on" : "Welcome email saved (off)");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="w-full">
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold">Welcome email to new leads</h2>
            <p className="text-sm text-muted-foreground">
              Sent to every lead added in Leads that has an email address, from the account above. Replies go to the lead&apos;s
              assigned person. Leads from forms are skipped, because the form already sends its own thank-you email.
            </p>
          </div>
          {s && <ToggleSwitch checked={enabled} onChange={setEnabled} label="Send the welcome email" />}
        </div>
        {!s ? (
          <SkeletonForm fields={2} />
        ) : (
          <>
            {!s.mailConfigured && (
              <p className="text-sm text-destructive">Email isn&apos;t set up yet, so nothing can be sent. Fill in the settings above first.</p>
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="welcome-subject">Subject</Label>
              <Input id="welcome-subject" value={subject} maxLength={255} onChange={(e) => setSubject(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="welcome-body">Message</Label>
              <Textarea id="welcome-body" rows={10} value={body} onChange={(e) => setBody(e.target.value)} />
              <p className="text-xs text-muted-foreground">
                You can use: {s.placeholders.map((p, i) => (
                  <span key={p.key}>
                    {i > 0 && ", "}
                    <code>{`{${p.key}}`}</code> ({p.label})
                  </span>
                ))}
                .
              </p>
            </div>
            <Button className="self-start" disabled={saving || !subject.trim() || !body.trim()} onClick={save}>
              {saving ? "Saving..." : "Save welcome email"}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
