/**
 * How long each meeting text field may be, shared by the form and the API.
 * Title matches its VARCHAR(191) column and location its VARCHAR(500). The notes column is TEXT
 * (65,535 bytes), so 15,000 characters still fits when every one of them takes four bytes.
 */
export const MEETING_LIMITS = { title: 191, description: 15000, location: 500 } as const;

const LABELS = { title: "Title", description: "Agenda / notes", location: "Location or link" } as const;

/** Says which field is too long and by how much, or null when all of them fit. */
export function meetingLengthError(fields: Partial<Record<keyof typeof MEETING_LIMITS, string | null>>): string | null {
  for (const key of Object.keys(MEETING_LIMITS) as (keyof typeof MEETING_LIMITS)[]) {
    const length = fields[key]?.length ?? 0;
    if (length > MEETING_LIMITS[key]) {
      return `${LABELS[key]} is too long: ${length.toLocaleString("en-US")} of ${MEETING_LIMITS[key].toLocaleString("en-US")} characters allowed.`;
    }
  }
  return null;
}
