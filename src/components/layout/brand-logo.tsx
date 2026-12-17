import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * The Aina wordmark, in the right colours for the theme showing.
 *
 * public/logo.png is crimson + deep teal on transparent, which works on light
 * surfaces but loses its teal tagline (and most of the crimson's contrast) on
 * the dark canvas. public/logo-dark.png is the same artwork recoloured for
 * dark surfaces. Both are rendered and CSS picks one, so there is no flash of
 * the wrong logo before next-themes has resolved the theme on the client.
 *
 * tone="onDark" is for surfaces that are dark in every theme (the teal
 * sidebar): it always shows the dark-surface version.
 */
export function BrandLogo({
  className,
  width = 72,
  height = 30,
  priority = false,
  tone = "auto",
}: {
  tone?: "auto" | "onDark";
  className?: string;
  width?: number;
  height?: number;
  priority?: boolean;
}) {
  if (tone === "onDark") {
    return (
      <Image src="/logo-dark.png" alt="Aina CRM" width={width} height={height} priority={priority} unoptimized className={cn("w-auto", className)} />
    );
  }
  return (
    <>
      <Image
        src="/logo.png"
        alt="Aina CRM"
        width={width}
        height={height}
        priority={priority}
        unoptimized
        className={cn("w-auto dark:hidden", className)}
      />
      <Image
        src="/logo-dark.png"
        alt="Aina CRM"
        width={width}
        height={height}
        priority={priority}
        unoptimized
        className={cn("hidden w-auto dark:block", className)}
      />
    </>
  );
}
