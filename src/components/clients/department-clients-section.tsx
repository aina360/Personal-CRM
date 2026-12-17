"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { SkeletonTable } from "@/components/ui/skeleton";
import { InitialsAvatar } from "@/components/ui/board";

/**
 * Every department's working clients (the Department Clients list), shown
 * read-only on the admin Clients page so an admin sees all clients in one
 * place. They're a different record from client accounts (a department and a
 * pipeline stage rather than a product category and contract dates), so they
 * get their own table; each row opens the client's own page, where it's edited.
 */

interface DepartmentClient {
  id: string;
  name: string;
  companyName: string | null;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  stage: string;
  department: { id: string; name: string } | null;
  assignedTo: { id: string; name: string } | null;
}

const STAGE_LABELS: Record<string, string> = {
  ENQUIRY: "Enquiry",
  CALLING: "Calling",
  MEETING: "Meeting",
  PLAN_DISCUSSION: "Plan Discussion",
  APPROVAL: "Approval",
  ONBOARDED: "Onboarded",
};

export function DepartmentClientsSection({ query }: { query: string }) {
  const router = useRouter();
  const [clients, setClients] = useState<DepartmentClient[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    fetch("/api/social/clients")
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (res.ok) {
          setClients(data.clients ?? []);
          setFailed(false);
        } else {
          setFailed(true);
        }
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [attempt]);

  const q = query.trim().toLowerCase();
  const visible = useMemo(() => {
    if (!clients || !q) return clients ?? [];
    return clients.filter((c) =>
      [c.name, c.companyName, c.contactPerson, c.phone, c.email, c.department?.name, c.assignedTo?.name].some((v) =>
        v?.toLowerCase().includes(q)
      )
    );
  }, [clients, q]);

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">
            Department clients{" "}
            {clients && <span className="ml-1 text-sm font-normal text-muted-foreground">{clients.length}</span>}
          </h2>
          <p className="text-xs text-muted-foreground">Each department&apos;s own clients. Open one to see or edit it.</p>
        </div>
        <Link href="/clients" className="text-xs font-medium text-teal-text hover:underline">
          Open Department Clients →
        </Link>
      </div>

      {failed ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-10 text-sm text-muted-foreground">
            Couldn&apos;t load department clients.
            <Button type="button" variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : !clients ? (
        <SkeletonTable rows={4} columns={5} />
      ) : visible.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            {clients.length === 0 ? "No department clients yet." : "No department clients match."}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    {["Client", "Department", "Contact", "Stage", "Assigned to"].map((h) => (
                      <th key={h} className="px-4 py-2.5 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => router.push(`/social-media/${c.id}`)}
                      className="cursor-pointer border-b border-border/50 align-top transition-colors last:border-0 hover:bg-accent"
                    >
                      <td className="px-4 py-3">
                        <Link href={`/social-media/${c.id}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                          {c.name}
                        </Link>
                        {c.companyName && <p className="text-xs text-muted-foreground">{c.companyName}</p>}
                      </td>
                      <td className="px-4 py-3">{c.department?.name ?? "Social Media"}</td>
                      <td className="px-4 py-3">
                        <p>{c.contactPerson ?? "—"}</p>
                        <p className="text-xs text-muted-foreground">{c.phone ?? c.email ?? ""}</p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={c.stage === "ONBOARDED" ? "teal" : "outline"}>{STAGE_LABELS[c.stage] ?? c.stage}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        {c.assignedTo ? (
                          <span className="flex items-center gap-1.5">
                            <InitialsAvatar name={c.assignedTo.name} size="sm" />
                            {c.assignedTo.name}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">Unassigned</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
