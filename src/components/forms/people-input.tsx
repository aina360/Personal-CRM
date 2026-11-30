"use client";

import { useRef } from "react";
import { Input } from "@/components/ui/input";
import { IconPlus, IconTrash } from "@/components/icons";
import type { PersonEntry, PickedFile } from "@/lib/form-fields";

/** A row also carries a client-only key, so a slow file read lands on the right person even after others are removed. */
type Row = PersonEntry & { key?: number };

const blank = (key: number): Row => ({ key, name: "", link: "", files: [] });

/**
 * The public form's "name + photos or link" block (a PEOPLE field): one card per
 * person and an "Add another" button underneath. Starts with a single empty card;
 * blank cards are ignored on submit.
 */
export function PeopleInput({
  label,
  namePlaceholder,
  people,
  maxPeople,
  maxNameLength,
  maxLinkLength,
  onChange,
  renderFiles,
}: {
  label: string;
  namePlaceholder: string | null;
  people: Row[];
  maxPeople: number;
  maxNameLength: number;
  maxLinkLength: number;
  onChange: (update: (rows: Row[]) => Row[]) => void;
  renderFiles: (files: PickedFile[], setFiles: (files: PickedFile[]) => void) => React.ReactNode;
}) {
  const nextKey = useRef(1);
  const rows = people.length > 0 ? people : [blank(0)];
  /** The stored list, or the single starting card before anything has been typed. */
  const current = (list: Row[]) => (list.length > 0 ? list : [blank(0)]);
  const patch = (key: number | undefined, change: Partial<Row>) => onChange((list) => current(list).map((r) => (r.key === key ? { ...r, ...change } : r)));

  return (
    <div className="flex flex-col gap-3">
      {rows.map((row, i) => (
        <div key={row.key ?? i} className="flex flex-col gap-2 rounded-md border border-border p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">Person {i + 1}</span>
            {rows.length > 1 && (
              <button
                type="button"
                aria-label={`Remove person ${i + 1}`}
                onClick={() => onChange((list) => current(list).filter((r) => r.key !== row.key))}
                className="rounded p-1 text-muted-foreground hover:bg-primary/5 hover:text-destructive"
              >
                <IconTrash className="h-4 w-4" />
              </button>
            )}
          </div>
          <Input
            aria-label={`${label}: name of person ${i + 1}`}
            placeholder={namePlaceholder || "Name"}
            maxLength={maxNameLength}
            value={row.name}
            onChange={(e) => patch(row.key, { name: e.target.value })}
          />
          {renderFiles(row.files, (files) => patch(row.key, { files }))}
          <Input
            type="url"
            aria-label={`${label}: photo link for person ${i + 1}`}
            placeholder="Or paste a photo / Drive link (https://...)"
            maxLength={maxLinkLength}
            value={row.link}
            onChange={(e) => patch(row.key, { link: e.target.value })}
          />
        </div>
      ))}
      {rows.length < maxPeople && (
        <button
          type="button"
          onClick={() => {
            const key = nextKey.current++;
            onChange((list) => [...current(list), blank(key)]);
          }}
          className="flex items-center justify-center gap-2 rounded-md border border-dashed border-input px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-foreground"
        >
          <IconPlus className="h-4 w-4" />
          Add another
        </button>
      )}
    </div>
  );
}
