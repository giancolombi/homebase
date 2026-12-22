import type { ReactNode } from "react";

import { PAGE_HEADER_CLASS } from "@/lib/headerClasses";
import { cn } from "@/lib/utils";

interface Props {
  title: string;
  subtitle?: string;
  /** Shown before the title, for example a back button. */
  leading?: ReactNode;
  /** The page's actions, shown on the right. */
  children?: ReactNode;
  className?: string;
}

export default function PageHeader({
  title,
  subtitle,
  leading,
  children,
  className,
}: Props) {
  return (
    <header
      data-testid="page-header"
      className={cn(
        PAGE_HEADER_CLASS,
        "flex items-center justify-between gap-3",
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        {leading}
        <div className="min-w-0">
          <h1 className="truncate text-lg md:text-xl font-semibold tracking-tight text-foreground">
            {title}
          </h1>
          {subtitle && (
            <p className="truncate text-xs md:text-sm text-muted-foreground">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {children && (
        <div className="flex shrink-0 items-center gap-2">{children}</div>
      )}
    </header>
  );
}
