"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { IconChevronLeft } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { Dropdown } from "@/components/ui/dropdown";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SkeletonForm } from "@/components/ui/skeleton";
import { useToast } from "@/components/providers/toast-provider";
import { formatFullDate, formatIstTime } from "@/lib/attendance-ui";

interface Snapshot {
  hasKey: boolean;
  startDate: string;
  lastSeenAt: string | null;
  lastDownloadAt: string | null;
  users: { id: string; name: string; surname: string | null }[];
  ids: { machineId: string; userId: string | null; punches: number; lastAt: string | null; recent: string[] }[];
  missingPunch: { id: string; date: string; checkIn: string | null; user: { name: string; surname: string | null } }[];
}

const NOBODY = "";
/** The sync program calls every 5 minutes; iAS should download at least every hour while the office is open. */
const LINK_STALE_MS = 20 * 60_000;
const DOWNLOAD_STALE_MS = 60 * 60_000;

const fullName = (u: { name: string; surname: string | null }) => [u.name, u.surname].filter(Boolean).join(" ");
const dayAndTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/**
 * Admin → Attendance → Machine: links the office attendance machine. Its
 * punches arrive from a small program on the office PC (tools/attendance-sync);
 * here an Admin gives that program its key and says whose each machine ID is.
 */
export default function AttendanceMachinePage() {
  const toast = useToast();
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [confirmKey, setConfirmKey] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);

  function show(data: Snapshot) {
    setSnap(data);
    setLoadedAt(Date.now());
  }

  useEffect(() => {
    const load = () =>
      fetch("/api/attendance/machine")
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
        .then(show);
    load().catch(() => toast.error("Couldn't load the machine link"));
    const timer = setInterval(() => load().catch(() => {}), 60_000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function patch(body: object, success: string) {
    const res = await fetch("/api/attendance/machine", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error("Not saved", data.error);
      return;
    }
    show(data as Snapshot);
    toast.success(success);
  }

  async function createKey() {
    const res = await fetch("/api/attendance/machine/key", { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error("No key created", data.error);
      return;
    }
    setNewKey(data.key);
    setSnap((s) => s && { ...s, hasKey: true });
  }

  const linkOk = !!snap?.lastSeenAt && loadedAt - Date.parse(snap.lastSeenAt) < LINK_STALE_MS;
  const downloadOld = !!snap?.lastDownloadAt && loadedAt - Date.parse(snap.lastDownloadAt) > DOWNLOAD_STALE_MS;
  const unmatched = snap?.ids.filter((i) => !i.userId).length ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/admin/attendance" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <IconChevronLeft className="h-4 w-4" />
          Attendance
        </Link>
        <h1 className="text-xl font-semibold">Attendance machine</h1>
        <p className="text-sm text-muted-foreground">
          The first punch of the day becomes the check-in and the last one the check-out, together with any times entered on the dashboard. Days
          someone has corrected or approved are never changed, and punches on days off aren&apos;t counted.
        </p>
      </div>

      {!snap ? (
        <SkeletonForm fields={4} />
      ) : (
        <>
          <Card>
            <CardContent className="flex flex-col gap-4 p-6">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold">Connection</h2>
                <Badge variant={linkOk ? "success" : "secondary"}>{linkOk ? "Connected" : snap.lastSeenAt ? "Not responding" : "Not set up"}</Badge>
              </div>
              <div className="grid gap-1 text-sm text-muted-foreground">
                <p>Office PC last connected: {snap.lastSeenAt ? dayAndTime(snap.lastSeenAt) : "never"}</p>
                <p>iAS last downloaded from the machine: {snap.lastDownloadAt ? dayAndTime(snap.lastDownloadAt) : "not known yet"}</p>
              </div>
              {snap.lastSeenAt && !linkOk && (
                <p className="text-sm text-destructive">Check that the office PC is on, signed in and online. Punches made meanwhile arrive once it is.</p>
              )}
              {linkOk && downloadOld && (
                <p className="text-sm text-destructive">
                  The link works, but iAS hasn&apos;t downloaded from the machine for over an hour. If the office is open, check that iAS is running
                  and its automatic download is on.
                </p>
              )}

              <div className="flex flex-col gap-2">
                <Label>Key for the sync program</Label>
                {newKey ? (
                  <>
                    <Input readOnly value={newKey} onFocus={(e) => e.target.select()} className="font-mono text-xs" />
                    <p className="text-xs text-muted-foreground">
                      Copy it now and paste it when the setup on the office PC asks for it. It won&apos;t be shown again.
                    </p>
                  </>
                ) : (
                  <Button size="sm" variant="outline" className="self-start" onClick={() => (snap.hasKey ? setConfirmKey(true) : createKey())}>
                    {snap.hasKey ? "Create a new key" : "Create the key"}
                  </Button>
                )}
              </div>

              <div className="flex max-w-xs flex-col gap-2">
                <Label>Count punches from</Label>
                <DatePicker
                  value={snap.startDate}
                  clearable={false}
                  onChange={(v) => v && v !== snap.startDate && patch({ startDate: v }, "Start date saved")}
                />
                <p className="text-xs text-muted-foreground">
                  An earlier date brings in older punches at the next sync. A later one doesn&apos;t remove days already filled in.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex flex-col gap-4 p-6">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold">Who is who</h2>
                {unmatched > 0 && <Badge variant="secondary">{unmatched} to match</Badge>}
              </div>
              <p className="text-sm text-muted-foreground">
                Choose the person for each ID. The names are in iAS under Master → Employee. Their attendance is filled in as soon as you choose.
              </p>
              {snap.ids.length === 0 ? (
                <p className="text-sm text-muted-foreground">The IDs appear here after the office PC sends its first punches.</p>
              ) : (
                <div className="flex flex-col divide-y divide-border">
                  {snap.ids.map((i) => (
                    <div key={i.machineId} className="grid items-center gap-2 py-3 md:grid-cols-[6rem_16rem_1fr]">
                      <span className="text-sm font-medium">ID {i.machineId}</span>
                      <Dropdown
                        value={i.userId ?? NOBODY}
                        disabled={savingId !== null}
                        onChange={async (v) => {
                          setSavingId(i.machineId);
                          await patch({ machineId: i.machineId, userId: v || null }, v ? `ID ${i.machineId} matched` : `ID ${i.machineId} is nobody now`);
                          setSavingId(null);
                        }}
                        options={[{ value: NOBODY, label: "Nobody" }, ...snap.users.map((u) => ({ value: u.id, label: fullName(u) }))]}
                      />
                      <span className="text-xs text-muted-foreground">
                        {i.punches} punches. Latest: {i.recent.length > 0 ? i.recent.map(dayAndTime).join(" · ") : i.lastAt && dayAndTime(i.lastAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {snap.missingPunch.length > 0 && (
            <Card>
              <CardContent className="flex flex-col gap-3 p-6">
                <h2 className="text-sm font-semibold">Only one punch ({snap.missingPunch.length})</h2>
                <p className="text-sm text-muted-foreground">
                  In the last month, these days have no check-out. The single punch is shown as the check-in, though it may have been the person
                  leaving. Correct them on the{" "}
                  <Link href="/admin/attendance" className="text-teal-text underline">
                    Attendance page
                  </Link>
                  .
                </p>
                <ul className="flex flex-col gap-1 text-sm">
                  {snap.missingPunch.map((m) => (
                    <li key={m.id}>
                      {formatFullDate(m.date)}: <span className="font-medium">{fullName(m.user)}</span>, punched at {formatIstTime(m.checkIn)}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirmKey}
        onOpenChange={setConfirmKey}
        title="Create a new key?"
        description="The current key stops working at once. Run the setup on the office PC again with the new one, or punches stop arriving."
        confirmLabel="Create a new key"
        loadingLabel="Creating…"
        onConfirm={createKey}
      />
    </div>
  );
}
