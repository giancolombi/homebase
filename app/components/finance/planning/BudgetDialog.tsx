import { useState } from "react";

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
import { money } from "@/lib/labels";
import { BUDGET_CATEGORIES } from "@/lib/planning/classify";
import { itemsOfKind, usePlanningStore } from "@/store/planningStore";
import type { BudgetLine } from "@/types/planning";

import { parseAmount, saving } from "./formHelpers";

interface Props {
  onClose: () => void;
  /** Recent monthly average per category, shown as a guide. */
  recentMonthly: Record<string, number>;
}

/** The family's monthly budget: one amount per spending category. */
export default function BudgetDialog({ onClose, recentMonthly }: Props) {
  const items = usePlanningStore((s) => s.items);
  const upsert = usePlanningStore((s) => s.upsert);
  // Mounted fresh each time it opens, so the form starts from what's saved.
  const [amounts, setAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      itemsOfKind<BudgetLine>(items, "budget").map((b) => [
        b.data.category,
        String(b.data.monthlyAmount),
      ]),
    ),
  );

  const total = Object.values(amounts).reduce(
    (sum, text) => sum + (parseAmount(text) ?? 0),
    0,
  );

  const handleSave = async () => {
    const saved = new Map(
      itemsOfKind<BudgetLine>(items, "budget").map((b) => [
        b.data.category,
        b.data.monthlyAmount,
      ]),
    );
    const ok = await saving(async () => {
      for (const c of BUDGET_CATEGORIES) {
        const amount = parseAmount(amounts[c.id] ?? "") ?? 0;
        if ((saved.get(c.id) ?? 0) === amount) continue;
        await upsert<BudgetLine>("budget", "category", {
          category: c.id,
          monthlyAmount: amount,
        });
      }
    });
    if (ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Monthly budget</DialogTitle>
          <DialogDescription>
            What we plan to spend each month. The dashboard scales it to the
            period you're looking at.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 space-y-2 overflow-y-auto pr-1">
          {BUDGET_CATEGORIES.map((c) => (
            <div key={c.id} className="grid grid-cols-5 items-center gap-2">
              <Label htmlFor={`budget-${c.id}`} className="col-span-3">
                {c.label}
                {(recentMonthly[c.id] ?? 0) > 0 && (
                  <span className="block text-xs font-normal text-muted-foreground">
                    Lately about {money(recentMonthly[c.id])} a month
                  </span>
                )}
              </Label>
              <Input
                id={`budget-${c.id}`}
                className="col-span-2"
                inputMode="decimal"
                placeholder="0"
                value={amounts[c.id] ?? ""}
                onChange={(e) =>
                  setAmounts((a) => ({ ...a, [c.id]: e.target.value }))
                }
              />
            </div>
          ))}
        </div>

        <DialogFooter className="items-center gap-2 sm:justify-between">
          <span className="text-sm text-muted-foreground">
            Total {money(total)} a month
          </span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={handleSave}>Save budget</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
