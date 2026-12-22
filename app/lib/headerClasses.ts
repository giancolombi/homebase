import { cn } from "@/lib/utils";

/** One height for the sidebar's header and every page's header, so the
 *  lines under them meet on a wide screen. */
export const HEADER_HEIGHT_CLASS = "md:h-18";

export const PAGE_HEADER_CLASS = cn(
  HEADER_HEIGHT_CLASS,
  "shrink-0 px-4 py-3 md:px-6 md:py-0 bg-card border-b border-border",
);
