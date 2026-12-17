"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog, DialogContent, DialogHeader, DialogBody, DialogFooter, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Dropdown } from "@/components/ui/dropdown";
import { useToast } from "@/components/providers/toast-provider";
import { userOptionLabel } from "@/lib/user-display";
import { leadProductOptions } from "@/lib/lead-products";
import { HANDOVER_TASK_DAYS, handoverClientName, handoverPlan, handoverProjectName } from "@/lib/lead-handover-core";
import type { AssignableUser } from "./types";

export interface HandoverLead {
  id: string;
  name: string;
  company: string | null;
  product: string | null;
  department: { id: string; name: string } | null;
  assignedTo: { id: string; name: string } | null;
}

const CATEGORY_LABEL: Record<string, string> = { CRM: "CRM", WEBSITE: "Website", WHATSAPP: "WhatsApp", SMM: "Social Media" };

/**
 * Hands a Won lead over to delivery (blueprint step 3): creates the client
 * record, a project with the product's 30-day milestones, and a handover
 * task for the delivery lead due within a day. Opens by itself when a lead
 * is moved to Won, and from the lead's own "Hand over" button.
 */
export function HandoverDialog({
  open,
  lead,
  assignableUsers,
  onClose,
  onDone,
}: {
  open: boolean;
  lead: HandoverLead;
  assignableUsers: AssignableUser[];
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const router = useRouter();
  const [departments, setDepartments] = useState<{ id: string; name: string }[] | null>(null);
  const [product, setProduct] = useState(lead.product ?? "");
  const [departmentId, setDepartmentId] = useState(lead.department?.id ?? "");
  const [deliveryLeadId, setDeliveryLeadId] = useState(lead.assignedTo?.id ?? "");
  const [createClient, setCreateClient] = useState(true);
  const [createProject, setCreateProject] = useState(true);
  const [createTask, setCreateTask] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setProduct(lead.product ?? "");
    setDepartmentId(lead.department?.id ?? "");
    setDeliveryLeadId(lead.assignedTo?.id ?? "");
    setCreateClient(true);
    setCreateProject(true);
    setCreateTask(true);
    fetch("/api/departments")
      .then((r) => r.json())
      .then((d) => setDepartments(Array.isArray(d.departments) ? d.departments : []))
      .catch(() => setDepartments([]));
    // Reset only when it opens or the lead changes, not on every parent render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lead.id]);

  const plan = handoverPlan(product || null);
  const canSubmit = !busy && !!plan && !!departmentId && (createClient || createProject);

  async function submit() {
    setBusy(true);
    try {
      // The product decides the client type and milestones; a lead without one gets it saved first.
      if (product !== (lead.product ?? "")) {
        const res = await fetch(`/api/leads/${lead.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ product }),
        });
        if (!res.ok) {
          toast.error("Couldn't save the product");
          return;
        }
      }
      const res = await fetch(`/api/leads/${lead.id}/handover`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ departmentId, deliveryLeadId: deliveryLeadId || null, createClient, createProject, createTask: createProject && createTask }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error("Not handed over", data.error);
        return;
      }
      toast.success("Handed over", createProject ? "Opening the new project." : "The client record is ready.");
      onDone();
      if (data.handover?.projectId) router.push(`/projects/${data.handover.projectId}`);
    } finally {
      setBusy(false);
    }
  }

  const check = (checked: boolean, set: (v: boolean) => void, label: string, detail: string, disabled = false) => (
    <label className={`flex items-start gap-2 text-sm ${disabled ? "opacity-50" : ""}`}>
      <input type="checkbox" className="mt-1" checked={checked && !disabled} disabled={disabled} onChange={(e) => set(e.target.checked)} />
      <span>
        <span className="font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{detail}</span>
      </span>
    </label>
  );

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Hand over {handoverClientName(lead)}</DialogTitle>
          <DialogDescription>
            The lead is Won. Set up the client for the delivery team now, or close this and use Hand over on the lead later.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <Label>Product</Label>
                <Dropdown value={product} onChange={setProduct} placeholder="Choose the product" options={leadProductOptions(lead.product)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>Delivered by</Label>
                <Dropdown
                  value={departmentId}
                  onChange={setDepartmentId}
                  placeholder={departments === null ? "Loading…" : "Choose a department"}
                  options={(departments ?? []).map((d) => ({ value: d.id, label: d.name }))}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>Delivery lead</Label>
                <Dropdown
                  value={deliveryLeadId}
                  onChange={setDeliveryLeadId}
                  placeholder="Choose a person"
                  options={assignableUsers.map((u) => ({ value: u.id, label: userOptionLabel(u), avatarDataUrl: u.avatarDataUrl, showAvatar: true }))}
                />
              </div>
            </div>
            {plan && <p className="text-xs text-muted-foreground">The blueprint hands {product} to the {plan.deliveredBy}.</p>}

            {!plan ? (
              <p className="text-sm text-muted-foreground">Choose the product first: it decides the client type and the project&apos;s milestones.</p>
            ) : (
              <div className="flex flex-col gap-3 rounded-md border border-border p-3">
                {check(createClient, setCreateClient, `Client record (${CATEGORY_LABEL[plan.category]})`, `${handoverClientName(lead)}, contract starting today, with the delivery lead and salesperson on its team.`)}
                {plan.category === "SMM" && (
                  <p className="-mt-1 pl-6 text-xs text-muted-foreground">
                    The Social Media team&apos;s client folder is created too, unless this lead already has one.
                  </p>
                )}
                {check(
                  createProject,
                  setCreateProject,
                  `Project: ${handoverProjectName(lead, product)}`,
                  `Milestones: ${plan.milestones.map((m) => `${m.title} (day ${m.days})`).join("; ")}.`
                )}
                {check(
                  createTask,
                  setCreateTask,
                  "Handover task for the delivery lead",
                  `Due in ${HANDOVER_TASK_DAYS === 1 ? "24 hours" : `${HANDOVER_TASK_DAYS} days`}: WhatsApp group with the client, kickoff within 3 working days, day-30 check-in.`,
                  !createProject
                )}
              </div>
            )}
          </div>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Later
          </Button>
          <Button type="button" disabled={!canSubmit} onClick={submit}>
            {busy ? "Handing over…" : "Hand over"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
