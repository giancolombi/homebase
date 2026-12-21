import { useState } from "react";
import { format } from "date-fns";
import { Pencil } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { money } from "@/lib/labels";
import { parseDay } from "@/lib/planning/dates";
import type { Dashboard, ProtectionRow } from "@/lib/planning/model";
import { usePlanningStore } from "@/store/planningStore";
import type { ProtectionItem, ProtectionStatus } from "@/types/planning";

import { parseAmount, saving } from "./formHelpers";
import { Section, SubHeading } from "./shared";

const STATUS_LABELS: Record<ProtectionStatus, string> = {
  done: "Done",
  needs_update: "Needs update",
  missing: "Missing",
};
const STATUS_ORDER: ProtectionStatus[] = ["done", "needs_update", "missing"];
const SECTIONS: ProtectionRow["section"][] = [
  "Insurance",
  "Wills and guardianship",
  "Beneficiaries",
];

function toItem(row: ProtectionRow): ProtectionItem {
  return {
    key: row.key,
    status: row.status,
    detail: row.detail,
    coverageAmount: row.coverageAmount,
    lastReviewed: row.lastReviewed,
  };
}

interface DialogProps {
  row: ProtectionRow;
  today: string;
  onClose: () => void;
}

function ProtectionDialog({ row, today, onClose }: DialogProps) {
  const upsert = usePlanningStore((s) => s.upsert);
  const [status, setStatus] = useState<ProtectionStatus>(row.status);
  const [coverage, setCoverage] = useState(
    row.coverageAmount === undefined ? "" : String(row.coverageAmount),
  );
  const [detail, setDetail] = useState(row.detail ?? "");
  const [lastReviewed, setLastReviewed] = useState(row.lastReviewed ?? today);

  const handleSave = async () => {
    const item: ProtectionItem = {
      key: row.key,
      status,
      detail: detail.trim() || undefined,
      coverageAmount: parseAmount(coverage),
      lastReviewed: lastReviewed || undefined,
    };
    if (await saving(() => upsert<ProtectionItem>("protection", "key", item))) {
      onClose();
    }
  };

  const isInsurance = row.section === "Insurance";

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{row.label}</DialogTitle>
          <DialogDescription>
            Note what's in place and when you last checked it.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="protection-status">Where does this stand?</Label>
            <Select
              value={status}
              onValueChange={(v) => setStatus(v as ProtectionStatus)}
            >
              <SelectTrigger id="protection-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_ORDER.map((s) => (
                  <SelectItem key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {isInsurance && (
            <div className="space-y-2">
              <Label htmlFor="protection-coverage">Coverage amount</Label>
              <Input
                id="protection-coverage"
                inputMode="decimal"
                value={coverage}
                onChange={(e) => setCoverage(e.target.value)}
                placeholder="500000"
              />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="protection-detail">
              {isInsurance ? "What we have" : "Notes"}
            </Label>
            <Input
              id="protection-detail"
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              placeholder={
                isInsurance
                  ? "20-year term policy through work"
                  : "Where it's kept, who is named"
              }
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="protection-reviewed">Last reviewed</Label>
            <Input
              id="protection-reviewed"
              type="date"
              value={lastReviewed}
              max={today}
              onChange={(e) => setLastReviewed(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function StatusBadge({ status }: { status: ProtectionStatus }) {
  return (
    <Badge
      variant={
        status === "done"
          ? "secondary"
          : status === "missing"
            ? "destructive"
            : "outline"
      }
      className={
        status === "needs_update"
          ? "border-amber-500 text-amber-700 dark:text-amber-400"
          : undefined
      }
    >
      {STATUS_LABELS[status]}
    </Badge>
  );
}

export default function ProtectionSection({ d }: { d: Dashboard }) {
  const upsert = usePlanningStore((s) => s.upsert);
  const [editing, setEditing] = useState<ProtectionRow | null>(null);
  const today = d.periods.today;
  const done = d.protection.filter((p) => p.status === "done").length;

  const markReviewed = (row: ProtectionRow) =>
    saving(() =>
      upsert<ProtectionItem>("protection", "key", {
        ...toItem(row),
        lastReviewed: today,
      }),
    );

  return (
    <Section
      number={6}
      title="Protection checklist"
      summary={`${done} of ${d.protection.length} done`}
    >
      {SECTIONS.map((section) => {
        const rows = d.protection.filter((p) => p.section === section);
        if (rows.length === 0) return null;
        return (
          <div key={section} className="space-y-2">
            <SubHeading>{section}</SubHeading>
            <ul className="divide-y divide-border rounded-lg border border-border">
              {rows.map((row) => (
                <li
                  key={row.key}
                  data-testid={`protection-${row.key}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm">{row.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {[
                        row.coverageAmount !== undefined
                          ? `${money(row.coverageAmount)} of cover`
                          : null,
                        row.detail,
                        row.lastReviewed
                          ? `Last reviewed ${format(parseDay(row.lastReviewed), "MMM d, yyyy")}`
                          : "Never reviewed",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {row.overdue && row.status === "done" && (
                      <Badge
                        variant="outline"
                        className="border-amber-500 text-amber-700 dark:text-amber-400"
                      >
                        Review due
                      </Badge>
                    )}
                    <StatusBadge status={row.status} />
                    {row.overdue && row.status === "done" && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => markReviewed(row)}
                      >
                        Reviewed today
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      aria-label={`Update ${row.label}`}
                      onClick={() => setEditing(row)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      {editing && (
        <ProtectionDialog
          key={editing.key}
          row={editing}
          today={today}
          onClose={() => setEditing(null)}
        />
      )}
    </Section>
  );
}
