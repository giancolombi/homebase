import { useState } from "react";
import { ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { money } from "@/lib/labels";
import type { UpcomingCost } from "@/lib/planning/cashflow";
import { addMonthsToMonth, monthOf } from "@/lib/planning/dates";
import type { Dashboard } from "@/lib/planning/model";
import { cn } from "@/lib/utils";
import { itemsOfKind, usePlanningStore } from "@/store/planningStore";
import type {
  PlannedCost,
  PlannedCostCategory,
  PlanSettings,
} from "@/types/planning";

import { parseAmount, saving } from "./formHelpers";
import { EmptyNote, Section } from "./shared";

const COST_CATEGORIES: { id: PlannedCostCategory; label: string }[] = [
  { id: "travel", label: "Travel" },
  { id: "home", label: "Home" },
  { id: "car", label: "Car" },
  { id: "medical", label: "Medical" },
  { id: "other", label: "Something else" },
];

function costCategoryLabel(id?: string): string {
  return COST_CATEGORIES.find((c) => c.id === id)?.label ?? id ?? "";
}

/**
 * Stop suggesting a bill from last year's history, because the family added
 * it to their own costs or dismissed it.
 */
function useHideSuggestion() {
  const items = usePlanningStore((s) => s.items);
  const add = usePlanningStore((s) => s.add);
  const update = usePlanningStore((s) => s.update);
  return (key: string) => {
    const settings = itemsOfKind<PlanSettings>(items, "setting")[0];
    const hiddenCosts = [...(settings?.data.hiddenCosts ?? []), key];
    return settings
      ? update<PlanSettings>(settings.id, { ...settings.data, hiddenCosts })
      : add<PlanSettings>("setting", { hiddenCosts });
  };
}

interface DialogProps {
  /** The saved cost being edited, or null to add a new one. */
  editingId: string | null;
  /** A bill from last year's history to start the form from. */
  suggestion?: UpcomingCost;
  today: string;
  onClose: () => void;
}

function PlannedCostDialog({
  editingId,
  suggestion,
  today,
  onClose,
}: DialogProps) {
  const items = usePlanningStore((s) => s.items);
  const add = usePlanningStore((s) => s.add);
  const update = usePlanningStore((s) => s.update);
  const hideSuggestion = useHideSuggestion();
  // Mounted fresh each time it opens, so the form starts from what's saved.
  const saved = editingId
    ? itemsOfKind<PlannedCost>(items, "planned_cost").find(
        (i) => i.id === editingId,
      )?.data
    : undefined;
  const existing: PlannedCost | undefined =
    saved ??
    (suggestion && {
      label: suggestion.label,
      category: "other",
      amount: suggestion.amount,
      month: suggestion.month,
      repeatsYearly: true,
    });
  const [label, setLabel] = useState(existing?.label ?? "");
  const [category, setCategory] = useState<PlannedCostCategory>(
    existing?.category ?? "travel",
  );
  const [amount, setAmount] = useState(existing ? String(existing.amount) : "");
  const [month, setMonth] = useState(
    existing?.month ?? addMonthsToMonth(monthOf(today), 1),
  );
  const [repeatsYearly, setRepeatsYearly] = useState(
    existing?.repeatsYearly ?? false,
  );

  const parsed = parseAmount(amount);
  const valid = label.trim() && parsed !== undefined && parsed > 0 && month;

  const handleSave = async () => {
    if (!valid) return;
    const data: PlannedCost = {
      label: label.trim(),
      category,
      amount: parsed!,
      month,
      repeatsYearly,
    };
    const ok = await saving(async () => {
      if (editingId) await update(editingId, data);
      else await add("planned_cost", data);
      if (suggestion?.key) await hideSuggestion(suggestion.key);
    });
    if (ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {editingId ? "Edit this cost" : "Add a big cost"}
          </DialogTitle>
          <DialogDescription>
            Something we know is coming, so it doesn't catch us out.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="cost-label">What is it?</Label>
            <Input
              id="cost-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Summer trip"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="cost-category">Kind</Label>
              <Select
                value={category}
                onValueChange={(v) => setCategory(v as PlannedCostCategory)}
              >
                <SelectTrigger id="cost-category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COST_CATEGORIES.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="cost-amount">Amount</Label>
              <Input
                id="cost-amount"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="3000"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="cost-month">Month</Label>
            <Input
              id="cost-month"
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="cost-repeats"
              checked={repeatsYearly}
              onCheckedChange={(v) => setRepeatsYearly(v === true)}
            />
            <Label htmlFor="cost-repeats" className="font-normal">
              Comes round every year
            </Label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!valid}>
            Save cost
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function UpcomingSection({ d }: { d: Dashboard }) {
  const remove = usePlanningStore((s) => s.remove);
  const hideSuggestion = useHideSuggestion();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<UpcomingCost>();
  const [showSuggested, setShowSuggested] = useState(false);

  const openDialog = (id: string | null, from?: UpcomingCost) => {
    setEditingId(id);
    setSuggestion(from);
    setDialogOpen(true);
  };

  return (
    <Section
      number={4}
      title="Big costs coming up"
      summary={
        d.upcoming.length
          ? `${money(d.upcomingTotal)} in the next 12 months`
          : "Nothing listed yet"
      }
      action={
        <Button size="sm" variant="outline" onClick={() => openDialog(null)}>
          <Plus className="mr-1 h-4 w-4" />
          Add a cost
        </Button>
      }
    >
      {d.upcoming.length === 0 ? (
        <EmptyNote>Nothing listed yet</EmptyNote>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Month</TableHead>
              <TableHead>Cost</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead className="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {d.upcoming.map((cost, index) => (
              <TableRow key={`${cost.month}-${cost.label}-${index}`}>
                <TableCell className="whitespace-nowrap">
                  {cost.monthLabel}
                </TableCell>
                <TableCell>
                  <span className="text-sm">{cost.label}</span>
                  <Badge variant="secondary" className="ml-2">
                    {costCategoryLabel(cost.category)}
                  </Badge>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {money(cost.amount)}
                </TableCell>
                <TableCell className="whitespace-nowrap px-2 text-right">
                  {cost.itemId && (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        aria-label={`Edit ${cost.label}`}
                        onClick={() => openDialog(cost.itemId!)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        aria-label={`Remove ${cost.label}`}
                        onClick={() => saving(() => remove(cost.itemId!))}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell colSpan={2}>Total over the next 12 months</TableCell>
              <TableCell
                className="text-right tabular-nums"
                data-testid="upcoming-total"
              >
                {money(d.upcomingTotal)}
              </TableCell>
              <TableCell />
            </TableRow>
          </TableFooter>
        </Table>
      )}

      {/* Guesses from last year's history. Never in the list or the total
          above until the family adds one; dismissed ones stay gone. */}
      {d.suggested.length > 0 && (
        <div className="mt-3">
          <Button
            variant="ghost"
            size="sm"
            className="justify-start text-left"
            aria-expanded={showSuggested}
            onClick={() => setShowSuggested((open) => !open)}
          >
            <ChevronDown className={cn(showSuggested && "rotate-180")} />
            {d.suggested.length === 1
              ? "1 bill from last year may come round again"
              : `${d.suggested.length} bills from last year may come round again`}
          </Button>
          {showSuggested && (
            <ul aria-label="Bills from last year" className="mt-2 space-y-2">
              {d.suggested.map((cost, index) => (
                <li
                  key={`${cost.key}-${index}`}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-muted px-3 py-2 text-sm"
                >
                  {/* The words keep a readable width; the buttons drop to
                      the next line before the name is squeezed. */}
                  <span className="flex min-w-48 flex-1 items-center gap-3">
                    <span className="text-muted-foreground">
                      {cost.monthLabel}
                    </span>
                    <span className="min-w-0 flex-1 break-words">
                      {cost.label}
                    </span>
                    <span className="tabular-nums">{money(cost.amount)}</span>
                  </span>
                  <span className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`Add ${cost.label} to our costs`}
                      onClick={() => openDialog(null, cost)}
                    >
                      Add
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Dismiss ${cost.label}`}
                      onClick={() => saving(() => hideSuggestion(cost.key!))}
                    >
                      Dismiss
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {dialogOpen && (
        <PlannedCostDialog
          editingId={editingId}
          suggestion={suggestion}
          today={d.periods.today}
          onClose={() => setDialogOpen(false)}
        />
      )}
    </Section>
  );
}
