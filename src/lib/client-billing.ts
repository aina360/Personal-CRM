/**
 * Payment parts for a client's project ("40, 30, 30"). Kept free of db imports
 * so both the Billing tab and the API use the same rules.
 */

export const MAX_PARTS = 12;

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * "40, 30, 30" → [40, 30, 30]. Returns a message instead when it can't be used.
 * `alreadyPlanned` is the percentage the client's existing parts add up to.
 */
export function parseSplit(text: string, alreadyPlanned = 0): number[] | string {
  const parts = text.split(/[,\s/+()%-]+/).filter(Boolean);
  if (parts.length === 0) return "Enter the parts, for example 40, 30, 30";
  if (parts.length > MAX_PARTS) return `At most ${MAX_PARTS} parts`;
  const numbers = parts.map(Number);
  if (numbers.some((n) => !Number.isFinite(n) || n <= 0 || n > 100)) return "Each part must be a number up to 100";
  return overLimit(alreadyPlanned + numbers.reduce((a, b) => a + b, 0)) ?? numbers.map(round2);
}

/** A message when the parts would add up to more than the whole. */
export function overLimit(totalPercent: number): string | null {
  return round2(totalPercent) > 100 ? `That adds up to ${round2(totalPercent)}%. The parts can't be more than 100%.` : null;
}

/** Starting names for `count` new parts; the user can rename them. */
export function partLabels(count: number, existing: number): string[] {
  if (existing === 0 && count === 1) return ["Full payment"];
  return Array.from({ length: count }, (_, i) => {
    if (existing === 0 && i === 0) return "Advance";
    if (existing === 0 && i === count - 1) return "Final payment";
    return `Part ${existing + i + 1}`;
  });
}

export function partAmount(projectValue: number | null, percent: number): number | null {
  return projectValue === null ? null : round2((projectValue * percent) / 100);
}

export function billingSummary(
  projectValue: number | null,
  payments: { percent: number; invoiceSentOn: string | null; receivedOn: string | null }[]
) {
  const sum = (list: typeof payments) => round2(list.reduce((total, p) => total + p.percent, 0));
  const receivedPercent = sum(payments.filter((p) => p.receivedOn));
  const receivedAmount = partAmount(projectValue, receivedPercent);
  return {
    plannedPercent: sum(payments),
    receivedPercent,
    receivedAmount,
    pendingAmount: receivedAmount === null || projectValue === null ? null : round2(projectValue - receivedAmount),
    invoicesSent: payments.filter((p) => p.invoiceSentOn).length,
  };
}
