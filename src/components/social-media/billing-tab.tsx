"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { SkeletonForm } from "@/components/ui/skeleton";
import { Tooltip } from "@/components/ui/tooltip";
import { IconTrash } from "@/components/icons";
import { useToast } from "@/components/providers/toast-provider";
import { billingSummary, partAmount } from "@/lib/client-billing";
import type { Billing } from "@/lib/client-billing-store";
import { istDateKey } from "@/lib/attendance";
import { formatMoney } from "@/lib/utils";

type Details = Billing["details"];
type Payment = Billing["payments"][number];

/** A project's details and payment parts, with invoice PDFs and sent/received ticks. */
export function BillingTab({ clientId }: { clientId: string }) {
  const toast = useToast();
  const [billing, setBilling] = useState<(Billing & { canEdit: boolean }) | null>(null);
  const [failed, setFailed] = useState(false);
  const base = `/api/social/clients/${clientId}/billing`;

  const load = useCallback(async () => {
    const res = await fetch(base);
    if (res.ok) setBilling(await res.json());
    else setFailed(true);
  }, [base]);

  useEffect(() => {
    load();
  }, [load]);

  /** Sends a change, shows any error, and reloads so the screen matches what was saved. */
  const send = useCallback(
    async (path: string, method: string, body?: object | FormData) => {
      const isFile = body instanceof FormData;
      const res = await fetch(base + path, {
        method,
        headers: body && !isFile ? { "Content-Type": "application/json" } : undefined,
        body: isFile ? body : body && JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error("Couldn't save", data.error);
      }
      await load();
      return res.ok;
    },
    [base, load, toast]
  );

  if (failed) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-sm text-muted-foreground">Couldn&apos;t load billing.</CardContent>
      </Card>
    );
  }
  if (!billing) return <SkeletonForm fields={4} />;

  return (
    <div className="flex flex-col gap-4">
      <Payments billing={billing} send={send} />
      <ProjectDetails details={billing.details} canEdit={billing.canEdit} send={send} />
    </div>
  );
}

type Send = (path: string, method: string, body?: object | FormData) => Promise<boolean>;

function Payments({ billing, send }: { billing: Billing & { canEdit: boolean }; send: Send }) {
  const { payments, canEdit, details } = billing;
  const [split, setSplit] = useState("");
  const [adding, setAdding] = useState(false);
  const summary = billingSummary(details.projectValue, payments);

  async function addParts(e: React.FormEvent) {
    e.preventDefault();
    setAdding(true);
    if (await send("/payments", "POST", { split })) setSplit("");
    setAdding(false);
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-5">
        <div>
          <h2 className="font-semibold">Payments &amp; invoices</h2>
          {payments.length > 0 && (
            <>
              <p className="mt-1 text-sm text-muted-foreground">
                Received {summary.receivedPercent}%
                {summary.receivedAmount !== null && ` (${formatMoney(summary.receivedAmount)})`}
                {summary.pendingAmount !== null && ` · Pending ${formatMoney(summary.pendingAmount)}`}
                {` · Invoices sent ${summary.invoicesSent} of ${payments.length}`}
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(summary.receivedPercent, 100)}%` }} />
              </div>
              {summary.plannedPercent < 100 && (
                <p className="mt-1 text-xs text-muted-foreground">The parts add up to {summary.plannedPercent}%, not 100%.</p>
              )}
            </>
          )}
        </div>

        {payments.length === 0 && <p className="text-sm text-muted-foreground">No payment parts yet.</p>}
        {payments.map((payment) => (
          <PaymentRow
            key={payment.id}
            payment={payment}
            amount={partAmount(details.projectValue, payment.percent)}
            canEdit={canEdit}
            send={send}
          />
        ))}

        {canEdit && summary.plannedPercent < 100 && (
          <form onSubmit={addParts} className="flex flex-col gap-1.5">
            <Label htmlFor="payment-split">{payments.length === 0 ? "How will they pay? (in %)" : "Add more parts (in %)"}</Label>
            <div className="flex gap-2">
              <Input
                id="payment-split"
                value={split}
                onChange={(e) => setSplit(e.target.value)}
                placeholder={payments.length === 0 ? "40, 30, 30" : String(100 - summary.plannedPercent)}
                className="max-w-xs"
                required
              />
              <Button type="submit" disabled={adding}>
                Add
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">40, 30, 30 makes three parts. 50, 50 makes two. 100 makes one.</p>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function PaymentRow({ payment, amount, canEdit, send }: { payment: Payment; amount: number | null; canEdit: boolean; send: Send }) {
  const [confirm, setConfirm] = useState<"part" | "invoice" | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const path = `/payments/${payment.id}`;
  const save = (data: object) => send(path, "PATCH", data);

  async function upload(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    const body = new FormData();
    body.set("file", file);
    await send(`${path}/invoice`, "POST", body);
    setUploading(false);
  }

  function tick(label: string, field: "invoiceSentOn" | "receivedOn") {
    const value = payment[field];
    return (
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={!!value}
            onChange={(checked) => canEdit && save({ [field]: checked ? istDateKey() : null })}
            aria-label={`${label}: ${payment.label}`}
          />
          {label}
        </label>
        {value &&
          (canEdit ? (
            <DatePicker value={value} onChange={(v) => v && save({ [field]: v })} clearable={false} className="w-40" />
          ) : (
            <span className="text-xs text-muted-foreground">{value}</span>
          ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          key={`label-${payment.label}`}
          defaultValue={payment.label}
          disabled={!canEdit}
          aria-label="Part name"
          className="w-40"
          onBlur={(e) => {
            const value = e.target.value.trim();
            if (value && value !== payment.label) save({ label: value });
            else e.target.value = payment.label;
          }}
        />
        <div className="flex items-center gap-1">
          <Input
            key={`percent-${payment.percent}`}
            type="number"
            min={1}
            max={100}
            step="0.01"
            defaultValue={payment.percent}
            disabled={!canEdit}
            aria-label={`Percent for ${payment.label}`}
            className="w-20"
            onBlur={(e) => {
              const value = Number(e.target.value);
              if (value > 0 && value !== payment.percent) save({ percent: value });
              else e.target.value = String(payment.percent);
            }}
          />
          <span className="text-sm text-muted-foreground">%</span>
        </div>
        <span className="text-sm font-medium tabular-nums">{amount === null ? "Add project value below" : formatMoney(amount)}</span>
        {canEdit && (
          <Tooltip label="Remove this part" wrapperClassName="ml-auto">
            <button
              type="button"
              aria-label={`Remove ${payment.label}`}
              onClick={() => setConfirm("part")}
              className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-primary/5 hover:text-destructive"
            >
              <IconTrash className="h-3.5 w-3.5" />
            </button>
          </Tooltip>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        {tick("Invoice sent", "invoiceSentOn")}
        {tick("Payment received", "receivedOn")}
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Due</span>
          {canEdit ? (
            <DatePicker value={payment.dueDate ?? ""} onChange={(v) => save({ dueDate: v || null })} className="w-40" />
          ) : (
            <span>{payment.dueDate ?? "—"}</span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {payment.invoiceFilePath ? (
          <>
            <a
              href={`/api/uploads/${payment.invoiceFilePath}?mode=view`}
              target="_blank"
              rel="noreferrer"
              className="max-w-56 truncate text-sm text-primary underline"
            >
              {payment.invoiceFileName}
            </a>
            {canEdit && (
              <Button size="sm" variant="outline" onClick={() => setConfirm("invoice")}>
                Remove PDF
              </Button>
            )}
          </>
        ) : (
          <span className="text-sm text-muted-foreground">No invoice PDF</span>
        )}
        {canEdit && (
          <>
            <input
              ref={fileInput}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                upload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <Button size="sm" variant="outline" disabled={uploading} onClick={() => fileInput.current?.click()}>
              {uploading ? "Uploading..." : payment.invoiceFilePath ? "Replace PDF" : "Upload invoice PDF"}
            </Button>
          </>
        )}
        <Input
          key={`note-${payment.note}`}
          defaultValue={payment.note ?? ""}
          disabled={!canEdit}
          placeholder="Note: UPI, bank, cheque no."
          aria-label={`Note for ${payment.label}`}
          className="min-w-48 flex-1"
          onBlur={(e) => {
            const value = e.target.value.trim();
            if (value !== (payment.note ?? "")) save({ note: value || null });
          }}
        />
      </div>

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={confirm === "invoice" ? "Remove the invoice PDF?" : `Remove ${payment.label}?`}
        description={
          confirm === "invoice"
            ? "The file is deleted for good."
            : "This payment part, its ticks and its invoice PDF are deleted for good."
        }
        confirmLabel="Remove"
        onConfirm={async () => {
          await send(confirm === "invoice" ? `${path}/invoice` : path, "DELETE");
        }}
      />
    </div>
  );
}

function ProjectDetails({ details, canEdit, send }: { details: Details; canEdit: boolean; send: Send }) {
  const toast = useToast();
  const initial = () => ({
    service: details.service ?? "",
    projectValue: details.projectValue === null ? "" : String(details.projectValue),
    startDate: details.startDate ?? "",
    deliveryDate: details.deliveryDate ?? "",
    renewalDate: details.renewalDate ?? "",
    websiteUrl: details.websiteUrl ?? "",
    gstNumber: details.gstNumber ?? "",
    address: details.address ?? "",
  });
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const saved = initial();
  const changed = (Object.keys(saved) as (keyof typeof saved)[]).some((k) => saved[k] !== form[k]);
  const set = (key: keyof typeof saved, value: string) => setForm((f) => ({ ...f, [key]: value }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const ok = await send("", "PATCH", {
      ...Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim() || null])),
      projectValue: form.projectValue === "" ? null : Number(form.projectValue),
    });
    if (ok) toast.success("Project details saved");
    setSaving(false);
  }

  function field(key: keyof typeof saved, label: string, props?: React.ComponentProps<typeof Input>) {
    return (
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`billing-${key}`}>{label}</Label>
        <Input id={`billing-${key}`} value={form[key]} disabled={!canEdit} onChange={(e) => set(key, e.target.value)} {...props} />
      </div>
    );
  }

  function dateField(key: "startDate" | "deliveryDate" | "renewalDate", label: string) {
    return (
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`billing-${key}`}>{label}</Label>
        {canEdit ? (
          <DatePicker id={`billing-${key}`} value={form[key]} onChange={(v) => set(key, v)} />
        ) : (
          <Input id={`billing-${key}`} value={form[key]} disabled />
        )}
      </div>
    );
  }

  // Only ever a web address, never javascript: or similar.
  const link = details.websiteUrl && (/^https?:\/\//i.test(details.websiteUrl) ? details.websiteUrl : `https://${details.websiteUrl}`);

  return (
    <Card>
      <CardContent className="p-5">
        <form onSubmit={save} className="flex flex-col gap-3">
          <h2 className="font-semibold">Project details</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {field("service", "Service / package", { placeholder: "New website, CRM setup..." })}
            {field("projectValue", "Project value (₹)", { type: "number", min: 0, step: "0.01" })}
            {dateField("startDate", "Start date")}
            {dateField("deliveryDate", "Delivery date")}
            {dateField("renewalDate", "Renewal date (domain / AMC)")}
            {field("websiteUrl", "Website link", { placeholder: "example.com" })}
            {field("gstNumber", "GST number")}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="billing-address">Billing address</Label>
            <Textarea
              id="billing-address"
              rows={2}
              value={form.address}
              disabled={!canEdit}
              onChange={(e) => set("address", e.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {link ? (
              <a href={link} target="_blank" rel="noreferrer" className="text-sm text-primary underline">
                Open website
              </a>
            ) : (
              <span />
            )}
            {canEdit && (
              <Button type="submit" disabled={saving || !changed}>
                {saving ? "Saving..." : "Save details"}
              </Button>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
