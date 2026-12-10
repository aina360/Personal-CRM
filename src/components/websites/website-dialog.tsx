"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogHeader, DialogBody, DialogFooter, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Dropdown } from "@/components/ui/dropdown";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/providers/toast-provider";
import { MAX_CUSTOM_STATUS, WEBSITE_STATUSES } from "@/lib/websites";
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

const OTHER = "__other__";

/** Add a website, or edit one. `customStatuses` are the statuses people have already typed under "Other", offered again so they can be reused. */
export function WebsiteDialog({ website, customStatuses, onClose, onSaved }: { website: WebsiteRecord | null; customStatuses: string[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [companyName, setCompanyName] = useState(website?.companyName ?? "");
  const [websiteUrl, setWebsiteUrl] = useState(website?.websiteUrl ?? "");
  const [status, setStatus] = useState<string>(website?.status ?? "WAITING_FOR_APPROVAL");
  const [otherStatus, setOtherStatus] = useState("");
  const chosenStatus = status === OTHER ? otherStatus.trim() : status;
  const otherRef = useRef<HTMLInputElement>(null);
  // The status list hands focus back to itself as it closes, so the new box is focused a moment later.
  useEffect(() => {
    if (status !== OTHER) return;
    const timer = setTimeout(() => otherRef.current?.focus(), 80);
    return () => clearTimeout(timer);
  }, [status]);
  const [renewal, setRenewal] = useState(website?.hostingRenewalDate ?? "");
  const [notes, setNotes] = useState(website?.notes ?? "");
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(website ? `/api/websites/${website.id}` : "/api/websites", {
        method: website ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyName, websiteUrl, status: chosenStatus, hostingRenewalDate: renewal || null, notes }),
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
                <Dropdown
                  value={status}
                  options={[...WEBSITE_STATUSES, ...customStatuses.map((s) => ({ value: s, label: s })), { value: OTHER, label: "Other…" }]}
                  onChange={setStatus}
                />
              </Field>
              {status === OTHER && (
                <Field label="Your status" hint="Saved so you can pick it again for other websites.">
                  <Input ref={otherRef} value={otherStatus} maxLength={MAX_CUSTOM_STATUS} onChange={(e) => setOtherStatus(e.target.value)} placeholder="e.g. Design in progress" />
                </Field>
              )}
              <Field label="Hostinger renewal date" hint="The date the hosting has to be renewed.">
                <DatePicker value={renewal} onChange={setRenewal} placeholder="Pick a date" />
              </Field>
              <Field label="Notes">
                <Textarea rows={3} maxLength={3000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything worth remembering: login owner, domain registrar, what is pending…" />
              </Field>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !companyName.trim() || !chosenStatus}>
              {saving ? "Saving…" : website ? "Save changes" : "Add website"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
