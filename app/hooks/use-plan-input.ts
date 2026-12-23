import { useEffect, useMemo } from "react";

import { useFamilyStore } from "@/store/familyStore";
import { toast } from "@/hooks/use-toast";
import type { DashboardInput } from "@/lib/planning/model";
import { itemsOfKind, usePlanningStore } from "@/store/planningStore";
import type {
  AccountMeta,
  BudgetLine,
  Goal,
  PlanSettings,
  PlannedCost,
  ProtectionItem,
} from "@/types/planning";

/**
 * Everything the money numbers are worked out from: the family's accounts
 * and transactions, and its saved plan. Loads the saved plan when the page
 * opens. Shared by the money dashboard and the money date so both always
 * work from the same inputs.
 */
export function usePlanInput(): Omit<DashboardInput, "mode"> {
  const familyId = useFamilyStore((s) => s.familyId);
  const bankAccounts = useFamilyStore((s) => s.bankAccounts);
  const transactions = useFamilyStore((s) => s.transactions);
  const members = useFamilyStore((s) => s.members);
  const items = usePlanningStore((s) => s.items);
  const load = usePlanningStore((s) => s.load);

  // Everything is worked out from today's date; nothing is hard-coded.
  const today = useMemo(() => new Date(), []);

  useEffect(() => {
    load(familyId).catch((err: Error) =>
      toast({
        title: "Couldn't load your saved plan",
        description: err.message,
        variant: "destructive",
      }),
    );
  }, [familyId, load]);

  return useMemo(
    () => ({
      bankAccounts,
      transactions,
      members,
      metas: itemsOfKind<AccountMeta>(items, "account_meta").map((i) => i.data),
      budgets: itemsOfKind<BudgetLine>(items, "budget").map((i) => i.data),
      goals: itemsOfKind<Goal>(items, "goal").map((i) => ({
        id: i.id,
        data: i.data,
      })),
      plannedCosts: itemsOfKind<PlannedCost>(items, "planned_cost").map(
        (i) => ({ id: i.id, data: i.data }),
      ),
      protection: itemsOfKind<ProtectionItem>(items, "protection").map(
        (i) => i.data,
      ),
      settings: itemsOfKind<PlanSettings>(items, "setting")[0]?.data ?? {},
      today,
    }),
    [bankAccounts, transactions, members, items, today],
  );
}
