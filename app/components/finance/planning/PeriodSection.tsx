import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, ChevronRight } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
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
import { money, percent, signedMoney } from "@/lib/labels";
import { BUDGET_CATEGORIES } from "@/lib/planning/classify";
import { monthLabel, monthOf } from "@/lib/planning/dates";
import type { Dashboard } from "@/lib/planning/model";
import { cn } from "@/lib/utils";

import BudgetDialog from "./BudgetDialog";
import { useSaveSettings } from "./formHelpers";
import { EmptyNote, Section, Stat, SubHeading } from "./shared";

/** Figures from the columns a narrow table hides, under the name. */
function Folded({ parts }: { parts: string[] }) {
  if (parts.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-x-3 text-xs font-normal text-muted-foreground @md:hidden">
      {parts.map((part) => (
        <span key={part}>{part}</span>
      ))}
    </span>
  );
}

/** How many payees a category lists before "Show all". */
const PAYEES_SHOWN = 8;

export default function PeriodSection({ d }: { d: Dashboard }) {
  const [budgetOpen, setBudgetOpen] = useState(false);
  // The category whose payees are listed, and whether all of them are.
  const [opened, setOpened] = useState<{ id: string; all: boolean } | null>(
    null,
  );
  const saveSettings = useSaveSettings();
  // Every payment to that payee, past and future, moves with it.
  const movePayee = (key: string, category: string) =>
    saveSettings((current) => ({
      categoryByPayee: { ...current.categoryByPayee, [key]: category },
    }));
  const { period, periodLastYear, ytd, ytdLastYear, budget, periods } = d;
  const periodLabel = period.range.label;
  const stillRunning = periods.primary.end > periods.today;
  // Say so when last year's figures only cover part of the period.
  const comparisonIncomplete =
    !!d.dataSince && d.dataSince > monthOf(periods.comparison.start);
  // Where the table is too narrow for its Budget and last-year columns,
  // those two figures go on one line under the name instead.
  const folded = (budgeted: number, lastYear: number) =>
    [
      budgeted > 0 && `Budget ${money(budgeted)}`,
      lastYear !== 0 && `${periodLastYear.range.label} ${money(lastYear)}`,
    ].filter((part): part is string => !!part);

  const recentMonthly = useMemo(() => {
    const months = Math.max(d.threeMonths.monthsWithData, 1);
    const totals: Record<string, number> = {};
    for (const row of d.threeMonths.fixedByCategory)
      totals[row.id] = row.amount;
    // Flexible categories: fall back to this period's monthly pace.
    for (const row of budget.rows) {
      if (totals[row.id] === undefined && budget.months > 0) {
        totals[row.id] = row.actual / budget.months;
      }
    }
    return months > 0 ? totals : {};
  }, [d.threeMonths, budget]);

  return (
    <Section
      number={2}
      title="How the period went"
      summary={`${periodLabel}${stillRunning ? " so far" : ""} · Spent ${money(period.spending)} · Savings rate ${percent(period.savingsRate)}`}
      action={
        <Button size="sm" variant="outline" onClick={() => setBudgetOpen(true)}>
          {budget.hasBudget ? "Edit budget" : "Set a budget"}
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label={`Savings rate, ${periodLabel}`}
          value={percent(period.savingsRate)}
          note={
            period.income > 0
              ? `Saved ${money(period.saved)} of ${money(period.income)} take-home`
              : "No take-home pay recorded"
          }
          tone={
            period.savingsRate === null
              ? "default"
              : period.savingsRate >= 0
                ? "good"
                : "bad"
          }
          testId="savings-rate"
        />
        <Stat
          label="Savings rate, year to date"
          value={percent(ytd.savingsRate)}
          note={
            ytdLastYear.savingsRate === null
              ? ytd.range.label
              : `${percent(ytdLastYear.savingsRate)} at this point last year`
          }
        />
        <Stat
          label={`Spending, ${periodLabel}`}
          value={money(period.spending)}
          note={`${money(periodLastYear.spending)} in ${periodLastYear.range.label}`}
        />
        <Stat
          label={`Net worth change, ${periodLabel}`}
          value={
            d.netWorthChange === null ? "–" : signedMoney(d.netWorthChange)
          }
          tone={
            d.netWorthChange === null
              ? "default"
              : d.netWorthChange >= 0
                ? "good"
                : "bad"
          }
          note={
            d.netWorthChange === null
              ? "Needs balance history from the start of the period"
              : undefined
          }
        />
      </div>

      <div className="space-y-2">
        <SubHeading>Spending by category</SubHeading>
        {budget.rows.length === 0 ? (
          <EmptyNote>No spending recorded for {periodLabel}</EmptyNote>
        ) : (
          <div className="@container">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">Spent</TableHead>
                  <TableHead className="hidden text-right @md:table-cell">
                    Budget
                  </TableHead>
                  <TableHead className="hidden w-32 @xl:table-cell" />
                  <TableHead className="hidden text-right @md:table-cell">
                    {periodLastYear.range.label}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {budget.rows.flatMap((row) => {
                  const payees = d.periodPayees[row.id] ?? [];
                  const isOpen = opened?.id === row.id && payees.length > 0;
                  const shown = opened?.all
                    ? payees
                    : payees.slice(0, PAYEES_SHOWN);
                  const under = folded(row.budget, row.lastYear);
                  return [
                    <TableRow key={row.id} data-testid={`budget-row-${row.id}`}>
                      <TableCell>
                        {payees.length > 0 ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="-ml-4 min-h-7 justify-start gap-1 px-0 py-0 text-left font-normal hover:bg-transparent hover:underline"
                            aria-expanded={isOpen}
                            onClick={() =>
                              setOpened(
                                isOpen ? null : { id: row.id, all: false },
                              )
                            }
                          >
                            <ChevronRight
                              className={cn(
                                "h-3 w-3 shrink-0 text-muted-foreground transition-transform",
                                isOpen && "rotate-90",
                              )}
                            />
                            {row.label}
                          </Button>
                        ) : (
                          <span className="text-sm">{row.label}</span>
                        )}
                        {row.flag === "over" && (
                          <Badge variant="destructive" className="ml-2 gap-1">
                            <ArrowUpRight className="h-3 w-3" />
                            {money(row.difference ?? 0)} over
                          </Badge>
                        )}
                        {row.flag === "under" && (
                          <Badge variant="secondary" className="ml-2 gap-1">
                            <ArrowDownRight className="h-3 w-3" />
                            {money(-(row.difference ?? 0))} under
                          </Badge>
                        )}
                        <Folded parts={under} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {money(row.actual)}
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums text-muted-foreground @md:table-cell">
                        {row.budget > 0 ? money(row.budget) : "–"}
                      </TableCell>
                      <TableCell className="hidden @xl:table-cell">
                        {row.budget > 0 && (
                          <Progress
                            value={Math.min(
                              (row.actual / row.budget) * 100,
                              100,
                            )}
                            aria-label={`${row.label}: ${money(row.actual)} of ${money(row.budget)}`}
                            className="h-2"
                          />
                        )}
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums text-muted-foreground @md:table-cell">
                        {money(row.lastYear)}
                      </TableCell>
                    </TableRow>,
                    isOpen && (
                      <TableRow
                        key={`${row.id}-payees`}
                        className="hover:bg-transparent"
                      >
                        <TableCell colSpan={5} className="bg-muted/40 py-2">
                          {/* As wide as the screen shows, even when the table scrolls sideways. */}
                          <div className="sticky left-4 w-[calc(100cqw-2rem)]">
                            <ul
                              aria-label={`${row.label}: who we paid`}
                              className="space-y-1"
                            >
                              {shown.map((payee) => (
                                <li
                                  key={payee.key}
                                  className="flex flex-wrap items-center gap-x-3 gap-y-1"
                                >
                                  <span className="min-w-32 flex-1 break-words text-sm">
                                    {payee.name}
                                  </span>
                                  <span className="text-sm tabular-nums text-muted-foreground">
                                    {money(payee.total)}
                                  </span>
                                  {payee.key && (
                                    <Select
                                      value={row.id}
                                      onValueChange={(category) =>
                                        movePayee(payee.key, category)
                                      }
                                    >
                                      <SelectTrigger
                                        aria-label={`Category for ${payee.name}`}
                                        className="h-8 w-52"
                                      >
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        {BUDGET_CATEGORIES.map((c) => (
                                          <SelectItem key={c.id} value={c.id}>
                                            {c.label}
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  )}
                                </li>
                              ))}
                            </ul>
                            {payees.length > shown.length && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="mt-1 text-muted-foreground"
                                onClick={() =>
                                  setOpened({ id: row.id, all: true })
                                }
                              >
                                Show all {payees.length}
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ),
                  ];
                })}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell>
                    Total
                    <Folded
                      parts={folded(budget.totalBudget, budget.totalLastYear)}
                    />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {money(budget.totalActual)}
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums @md:table-cell">
                    {budget.totalBudget > 0 ? money(budget.totalBudget) : "–"}
                  </TableCell>
                  <TableCell className="hidden @xl:table-cell" />
                  <TableCell className="hidden text-right tabular-nums @md:table-cell">
                    {money(budget.totalLastYear)}
                  </TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        )}
        {comparisonIncomplete && (
          <p
            className="text-xs text-muted-foreground"
            data-testid="comparison-note"
          >
            Our transactions start in {monthLabel(d.dataSince!)}, so{" "}
            {periodLastYear.range.label} is not a full comparison yet.
          </p>
        )}
      </div>

      {budgetOpen && (
        <BudgetDialog
          onClose={() => setBudgetOpen(false)}
          recentMonthly={recentMonthly}
        />
      )}
    </Section>
  );
}
