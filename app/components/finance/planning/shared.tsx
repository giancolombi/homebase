import type { ReactNode } from "react";

import {
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { cn } from "@/lib/utils";

interface SectionProps {
  number: number;
  title: string;
  /** One plain sentence under the title. */
  summary?: string;
  action?: ReactNode;
  children: ReactNode;
}

/** One numbered section of the money dashboard. */
export function Section({
  number,
  title,
  summary,
  action,
  children,
}: SectionProps) {
  // Closed by default: the page is a short list of sections, and each one
  // opens for its detail.
  return (
    <AccordionItem
      value={`section-${number}`}
      data-testid={`money-section-${number}`}
      className="rounded-lg border border-border bg-card px-4 shadow-sm md:px-6"
    >
      <AccordionTrigger className="gap-3 text-left hover:no-underline">
        <span>
          <span
            data-section-title
            className="block text-base font-semibold text-foreground"
          >
            {number}. {title}
          </span>
          {summary && (
            <span className="mt-0.5 block text-xs font-normal text-muted-foreground md:text-sm">
              {summary}
            </span>
          )}
        </span>
      </AccordionTrigger>
      <AccordionContent className="space-y-5 pb-5">
        {action && <div className="flex justify-end">{action}</div>}
        {children}
      </AccordionContent>
    </AccordionItem>
  );
}

interface StatProps {
  label: string;
  value: string;
  note?: ReactNode;
  tone?: "default" | "good" | "bad";
  /** Larger, for the one number a section is about. */
  emphasis?: boolean;
  testId?: string;
}

export function Stat({
  label,
  value,
  note,
  tone,
  emphasis,
  testId,
}: StatProps) {
  return (
    <div
      className={cn(
        "rounded-lg bg-muted/50 p-3",
        emphasis && "border-2 border-primary bg-primary/5 p-4",
      )}
    >
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        data-testid={testId}
        className={cn(
          // A long amount wraps inside its tile; it never spills out.
          "wrap-anywhere font-semibold text-foreground tabular-nums",
          emphasis ? "text-3xl md:text-4xl" : "text-xl",
          tone === "good" && "text-emerald-600 dark:text-emerald-400",
          tone === "bad" && "text-destructive",
        )}
      >
        {value}
      </p>
      {note && (
        <p className="mt-0.5 break-words text-xs text-muted-foreground">
          {note}
        </p>
      )}
    </div>
  );
}

export function SubHeading({ children }: { children: ReactNode }) {
  return <h4 className="text-sm font-semibold text-foreground">{children}</h4>;
}

/**
 * Figures from the columns a narrow table hides, on a line under the name.
 * The table sits in an `@container` wrapper and hides those columns below
 * the `@md` width.
 */
export function Folded({ parts }: { parts: string[] }) {
  if (parts.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-x-3 text-xs font-normal text-muted-foreground @md:hidden">
      {parts.map((part) => (
        <span key={part}>{part}</span>
      ))}
    </span>
  );
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-border p-3 text-sm text-muted-foreground">
      {children}
    </p>
  );
}
