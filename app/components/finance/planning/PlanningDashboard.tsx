import { useEffect, useMemo, useState } from "react";
import { Info, MessageCircleWarning, X } from "lucide-react";

import { Accordion } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { toast } from "@/hooks/use-toast";
import { money, percent, signedMoney } from "@/lib/labels";
import { VIEW_MODES, defaultMode } from "@/lib/planning/dates";
import type { ViewMode } from "@/lib/planning/dates";
import { buildDashboard, flagKey } from "@/lib/planning/model";
import type { DashboardInput } from "@/lib/planning/model";
import { useFamilyStore } from "@/store/familyStore";
import { itemsOfKind, usePlanningStore } from "@/store/planningStore";
import type {
  AccountMeta,
  BudgetLine,
  Goal,
  PlanSettings,
  PlannedCost,
  ProtectionItem,
} from "@/types/planning";

import BusinessSection from "./BusinessSection";
import CashFlowSection from "./CashFlowSection";
import FlowChart from "./FlowChart";
import { saving } from "./formHelpers";
import GoalsSection from "./GoalsSection";
import PeriodSection from "./PeriodSection";
import ProtectionSection from "./ProtectionSection";
import { Stat } from "./shared";
import SnapshotSection from "./SnapshotSection";
import StandSection from "./StandSection";
import UpcomingSection from "./UpcomingSection";

/** The family money dashboard: one view selector over eight sections. */
export default function PlanningDashboard() {
  const familyId = useFamilyStore((s) => s.familyId);
  const bankAccounts = useFamilyStore((s) => s.bankAccounts);
  const transactions = useFamilyStore((s) => s.transactions);
  const members = useFamilyStore((s) => s.members);
  const items = usePlanningStore((s) => s.items);
  const load = usePlanningStore((s) => s.load);
  const add = usePlanningStore((s) => s.add);
  const update = usePlanningStore((s) => s.update);

  // Everything is worked out from today's date; nothing is hard-coded.
  const today = useMemo(() => new Date(), []);
  const [mode, setMode] = useState<ViewMode>(() => defaultMode(today));

  useEffect(() => {
    load(familyId).catch((err: Error) =>
      toast({
        title: "Couldn't load your saved plan",
        description: err.message,
        variant: "destructive",
      }),
    );
  }, [familyId, load]);

  const input = useMemo<Omit<DashboardInput, "mode">>(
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

  const d = useMemo(() => buildDashboard({ ...input, mode }), [input, mode]);

  // The chart's title already says when goals don't fit.
  const flags = d.flags.filter((f) => f.id !== "goals-over");

  // A dismissed line stays away for the rest of the calendar year.
  const year = d.periods.currentYear;
  const saveHiddenFlags = (hiddenFlags: string[]) => {
    const settings = itemsOfKind<PlanSettings>(items, "setting")[0];
    return saving(() =>
      settings
        ? update<PlanSettings>(settings.id, { ...settings.data, hiddenFlags })
        : add<PlanSettings>("setting", { hiddenFlags }),
    );
  };
  const dismissFlag = (id: string) =>
    saveHiddenFlags([
      ...(input.settings.hiddenFlags ?? []).filter((key) =>
        key.endsWith(`@${year}`),
      ),
      flagKey(id, year),
    ]);
  const showAgain = d.dismissedFlags > 0 && (
    <Button
      variant="ghost"
      size="sm"
      className="justify-start text-left text-muted-foreground"
      onClick={() => saveHiddenFlags([])}
    >
      {d.dismissedFlags} "Worth a talk"{" "}
      {d.dismissedFlags === 1 ? "line" : "lines"} dismissed for {year}. Show
      again
    </Button>
  );

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="space-y-2">
        <ToggleGroup
          type="single"
          value={mode}
          onValueChange={(v) => v && setMode(v as ViewMode)}
          variant="outline"
          aria-label="Choose a view"
          className="flex-wrap justify-start"
        >
          {VIEW_MODES.map((m) => (
            <ToggleGroupItem key={m.id} value={m.id} className="px-3">
              {m.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <p className="text-sm text-muted-foreground" data-testid="view-period">
          <span className="font-medium text-foreground">
            {d.periods.primary.label}
          </span>{" "}
          vs {d.periods.comparison.label}
        </p>
      </div>

      {/* The short version. Each section below opens for the detail. */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat
          label="Net worth"
          value={money(d.netWorth.netWorth)}
          note={
            d.netWorthChange === null
              ? undefined
              : `${signedMoney(d.netWorthChange)} in ${d.periods.primary.label}`
          }
          testId="glance-net-worth"
        />
        <Stat
          label="Monthly leftover"
          value={money(d.leftover)}
          note="Funds our goals"
          tone={d.leftover >= 0 ? "default" : "bad"}
          emphasis
          testId="glance-leftover"
        />
        <Stat
          label={`Savings rate, ${d.periods.primary.label}`}
          value={percent(d.period.savingsRate)}
          note={`${percent(d.ytd.savingsRate)} year to date`}
          testId="glance-savings-rate"
        />
      </div>

      <FlowChart d={d} />

      {flags.length > 0 ? (
        <Card className="border-amber-500/40">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Worth a talk</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <ul aria-label="Worth a talk">
              {flags.map((flag) => (
                <li key={flag.id} className="flex items-center gap-2">
                  {flag.level === "talk" ? (
                    <MessageCircleWarning className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  ) : (
                    <Info className="h-4 w-4 shrink-0 text-muted-foreground" />
                  )}
                  <p
                    className="min-w-0 flex-1 text-sm text-foreground"
                    title={flag.detail}
                  >
                    {flag.title}
                  </p>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground"
                    aria-label={`Dismiss: ${flag.title}`}
                    onClick={() => dismissFlag(flag.id)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
            {showAgain}
          </CardContent>
        </Card>
      ) : (
        showAgain
      )}

      <Accordion type="multiple" className="space-y-3">
        <StandSection d={d} />
        <PeriodSection d={d} />
        <CashFlowSection d={d} />
        <UpcomingSection d={d} />
        <GoalsSection d={d} />
        <ProtectionSection d={d} />
        <BusinessSection d={d} />
        <SnapshotSection d={d} input={input} />
      </Accordion>
    </div>
  );
}
