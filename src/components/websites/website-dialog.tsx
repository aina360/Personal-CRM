"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogHeader, DialogBody, DialogFooter, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Dropdown } from "@/components/ui/dropdown";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/providers/toast-provider";
import { WEBSITE_STATUSES } from "@/lib/websites";
import type { WebsiteRecord } from "@/lib/websites-access";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Add a website, or edit one. */
export function WebsiteDialog({ website, onClose, onSaved }: { website: WebsiteRecord | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [companyName, setCompanyName] = useState(website?.companyName ?? "");
  const [websiteUrl, setWebsiteUrl] = useState(website?.websiteUrl ?? "");
  const [status, setStatus] = useState<string>(website?.status ?? "WAITING_FOR_APPROVAL");
  const [renewal, setRenewal] = useState(website?.hostingRenewalDate ?? "");
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(website ? `/api/websites/${website.id}` : "/api/websites", {
        method: website ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyName, websiteUrl, status, hostingRenewalDate: renewal || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return toast.error("Couldn't save the website", data.error);
      toast.success(website ? "Website updated" : "Website added", companyName.trim());
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && !saving && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>{website ? "Edit website" : "Add website"}</DialogTitle>
            <DialogDescription>A site the Software department builds and hosts for a company.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <div className="flex flex-col gap-4">
              <Field label="Company name">
                <Input value={companyName} maxLength={190} autoFocus onChange={(e) => setCompanyName(e.target.value)} placeholder="e.g. Sunrise Wealth" />
              </Field>
              <Field label="Company URL" hint="The website address. You can open it from the list.">
                <Input type="text" inputMode="url" value={websiteUrl} maxLength={500} onChange={(e) => setWebsiteUrl(e.target.value)} placeholder="example.com" />
              </Field>
              <Field label="Status">
                <Dropdown value={status} options={[...WEBSITE_STATUSES]} onChange={setStatus} />
              </Field>
              <Field label="Hostinger renewal date" hint="The date the hosting has to be renewed.">
                <DatePicker value={renewal} onChange={setRenewal} placeholder="Pick a date" />
              </Field>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !companyName.trim()}>
              {saving ? "Saving…" : website ? "Save changes" : "Add website"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
