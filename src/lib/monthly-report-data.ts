import { dateFromKey } from "@/lib/attendance";
import type { EntryBody } from "@/lib/monthly-report";

/** Prisma data for an entry's own scalar fields (client and post lines are handled by the caller). */
export function entryData(b: EntryBody) {
  const date = (key: string | null | undefined) => (key ? dateFromKey(key) : null);
  return {
    date: dateFromKey(b.date),
    title: b.title,
    script: b.script,
    caption: b.caption,
    pages: b.pages ?? null,
    editDueDate: date(b.editDueDate),
    postedOn: date(b.postedOn),
    postingTime: b.postingTime ?? null,
    videoLink: b.videoLink,
    notes: b.notes,
  };
}
