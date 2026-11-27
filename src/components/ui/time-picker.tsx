"use client";

import { useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { IconClock, IconX } from "@/components/icons";
import { cn } from "@/lib/utils";

interface TimePickerProps {
  /** 24-hour "HH:mm", or "" for none. */
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  id?: string;
}

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const pad = (n: number) => String(n).padStart(2, "0");

/** "14:05" → { hour: 2, minute: 5, meridiem: "PM" } */
function parts(value: string) {
  const [h, m] = value.split(":").map(Number);
  return { hour: h % 12 === 0 ? 12 : h % 12, minute: m, meridiem: h >= 12 ? ("PM" as const) : ("AM" as const) };
}

const toValue = (hour: number, minute: number, meridiem: "AM" | "PM") => `${pad((hour % 12) + (meridiem === "PM" ? 12 : 0))}:${pad(minute)}`;

function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "flex h-9 items-center justify-center rounded-md text-sm tabular-nums transition-colors",
        on ? "bg-primary font-semibold text-primary-foreground" : "border border-border hover:bg-primary/10"
      )}
    >
      {children}
    </button>
  );
}

/**
 * Time-only picker in the app's own style (the browser's native time popup
 * ignores the theme). Hours and five-minute steps are one tap each; any other
 * minute can be typed.
 */
export function TimePicker({ value, onChange, placeholder = "Pick a time", disabled, className, id }: TimePickerProps) {
  const [open, setOpen] = useState(false);
  const current = value ? parts(value) : null;
  // What a first tap builds on when nothing is chosen yet.
  const { hour, minute, meridiem } = current ?? { hour: 10, minute: 0, meridiem: "AM" as const };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          id={id}
          disabled={disabled}
          className={cn(
            "flex h-9 w-full items-center gap-2 rounded-md border border-input bg-transparent px-3 text-sm transition-colors hover:border-ring/50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
            className
          )}
        >
          <IconClock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className={cn("flex-1 text-left tabular-nums", !current && "text-muted-foreground")}>
            {current ? `${current.hour}:${pad(current.minute)} ${current.meridiem}` : placeholder}
          </span>
          {current && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Clear time"
              onClick={(e) => {
                e.stopPropagation();
                onChange("");
              }}
              className="shrink-0 rounded-sm text-muted-foreground hover:text-foreground"
            >
              <IconX className="h-3.5 w-3.5" />
            </span>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          collisionPadding={8}
          className="z-50 flex max-h-[var(--radix-popover-content-available-height)] w-64 flex-col gap-3 overflow-y-auto rounded-md border border-border bg-popover p-3 text-popover-foreground shadow-lg"
        >
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">Hour</p>
            <div className="grid grid-cols-4 gap-1.5">
              {HOURS.map((h) => (
                <Choice key={h} on={current?.hour === h} onClick={() => onChange(toValue(h, minute, meridiem))}>
                  {h}
                </Choice>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <p className="text-xs font-medium text-muted-foreground">Minutes</p>
              <input
                type="number"
                min={0}
                max={59}
                aria-label="Exact minutes"
                value={current ? current.minute : ""}
                placeholder="00"
                onFocus={(e) => e.target.select()}
                onChange={(e) => onChange(toValue(hour, Math.min(59, Math.max(0, Math.floor(Number(e.target.value) || 0))), meridiem))}
                className="h-6 w-14 rounded border border-input bg-transparent px-1.5 text-xs tabular-nums focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {MINUTES.map((m) => (
                <Choice key={m} on={current?.minute === m} onClick={() => onChange(toValue(hour, m, meridiem))}>
                  {pad(m)}
                </Choice>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {(["AM", "PM"] as const).map((m) => (
              <Choice key={m} on={current?.meridiem === m} onClick={() => onChange(toValue(hour, minute, m))}>
                {m}
              </Choice>
            ))}
          </div>
          <button type="button" onClick={() => setOpen(false)} className="h-8 rounded-md bg-primary text-xs font-medium text-primary-foreground">
            Done
          </button>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
