"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconChevronRight } from "@/components/icons";

/** Words that read wrong when simply title-cased. */
const LABELS: Record<string, string> = {
  crm: "CRM",
  "social-media": "Social Media",
  "monthly-report": "Client Monthly Report",
  whatsapp: "WhatsApp",
};

/** Record ids (cuids, uuids, numbers) say nothing to a person, so the trail skips them. */
function isId(segment: string) {
  return /^\d+$/.test(segment) || /^[0-9a-f-]{16,}$/i.test(segment) || (/\d/.test(segment) && segment.length >= 16);
}

function label(segment: string) {
  const s = decodeURIComponent(segment);
  return LABELS[s] ?? s.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * "Aina CRM › Admin › Users" in the top bar: where you are, built from the
 * URL so every module gets it without registering anything. Earlier
 * segments link back up; the last one is the current page.
 */
export function PageTrail() {
  const pathname = usePathname() ?? "/";
  const segments = pathname.split("/").filter(Boolean);
  const crumbs = segments
    .map((seg, i) => ({ seg, href: "/" + segments.slice(0, i + 1).join("/") }))
    .filter(({ seg }) => !isId(seg));

  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-sm md:flex">
      <Link href="/" className="flex shrink-0 items-center gap-2 font-medium text-muted-foreground transition-colors hover:text-foreground">
        <span className="h-2 w-2 rounded-full bg-primary" />
        Aina CRM
      </Link>
      {crumbs.length === 0 ? (
        <>
          <IconChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />
          <span className="truncate font-semibold text-foreground">Dashboard</span>
        </>
      ) : (
        crumbs.map(({ seg, href }, i) => (
          <span key={href} className="flex min-w-0 items-center gap-1.5">
            <IconChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />
            {i === crumbs.length - 1 ? (
              <span className="truncate font-semibold text-foreground">{label(seg)}</span>
            ) : (
              <Link href={href} className="truncate text-muted-foreground transition-colors hover:text-foreground">
                {label(seg)}
              </Link>
            )}
          </span>
        ))
      )}
    </nav>
  );
}
