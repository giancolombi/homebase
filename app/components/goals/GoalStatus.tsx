import { Check, Minus, TrendingUp, TriangleAlert } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { STATUS_LABEL } from "@/lib/goals";
import { cn } from "@/lib/utils";
import type { GoalStatus as Status } from "@/types/goal";

const ICON = {
  on_track: TrendingUp,
  off_track: TriangleAlert,
  done: Check,
  dropped: Minus,
};

const TONE: Record<Status, string> = {
  on_track: "border-primary/30 text-primary",
  off_track: "border-destructive/30 text-destructive",
  done: "text-foreground",
  dropped: "text-muted-foreground",
};

/** A goal's status as a word with an icon. Never colour alone. */
export default function GoalStatus({ status }: { status: Status }) {
  const Icon = ICON[status];
  return (
    <Badge
      variant="outline"
      className={cn("shrink-0 gap-1 font-medium", TONE[status])}
    >
      <Icon aria-hidden className="h-3 w-3" />
      {STATUS_LABEL[status]}
    </Badge>
  );
}
