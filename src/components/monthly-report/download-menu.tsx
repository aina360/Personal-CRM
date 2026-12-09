"use client";

import { useState } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Button } from "@/components/ui/button";
import { IconDownload } from "@/components/icons";
import { useToast } from "@/components/providers/toast-provider";

/** "Download" on the monthly report: the month on screen or its whole year, for the chosen client or all of them. */
export function DownloadMenu({ year, month, monthLabel, clientId }: { year: string; month: string; monthLabel: string; clientId: string | null }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function download(wholeYear: boolean) {
    setBusy(true);
    try {
      const params = new URLSearchParams({ year, ...(!wholeYear && { month }), ...(clientId && { clientId }) });
      const res = await fetch(`/api/monthly-report/export?${params}`);
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        return toast.error("Couldn't download the report", d.error);
      }
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = res.headers.get("Content-Disposition")?.match(/filename="(.+)"/)?.[1] ?? "monthly-report.xlsx";
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Couldn't download the report", "Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const item = "cursor-pointer whitespace-nowrap rounded-md px-2 py-1.5 text-sm outline-none hover:bg-primary/5 data-[highlighted]:bg-primary/5";

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button type="button" variant="outline" disabled={busy}>
          <IconDownload className="h-4 w-4" />
          {busy ? "Preparing…" : "Download"}
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} collisionPadding={8} className="z-50 w-max min-w-44 rounded-lg border border-border bg-popover p-1.5 text-popover-foreground shadow-lg">
          <DropdownMenu.Item className={item} onSelect={() => download(false)}>
            {monthLabel} {year}
          </DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={() => download(true)}>
            Whole year {year}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
