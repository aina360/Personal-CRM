/**
 * The products Aina Tech sells. A lead's product is picked from this list so
 * the WhatsApp welcome, the reports and (later) routing to the right
 * department can rely on it. Leads created before the list existed may still
 * hold free text; that is shown as it is and kept until someone picks a
 * product from the list.
 *
 * No server imports: the lead dialogs use this too.
 */
export const LEAD_PRODUCTS = ["Website", "Social Media Marketing", "WhatsApp API", "Aina CRM", "Zoho CRM"] as const;

export type LeadProduct = (typeof LEAD_PRODUCTS)[number];

export function isLeadProduct(value: unknown): value is LeadProduct {
  return typeof value === "string" && (LEAD_PRODUCTS as readonly string[]).includes(value);
}

/**
 * Options for a product picker. A lead still holding an old free-text value
 * gets that value listed too, so the picker shows what is saved instead of
 * looking empty.
 */
export function leadProductOptions(current?: string | null): { value: string; label: string }[] {
  const options: { value: string; label: string }[] = LEAD_PRODUCTS.map((p) => ({ value: p, label: p }));
  if (current && !isLeadProduct(current)) options.push({ value: current, label: `${current} (old value)` });
  return options;
}
