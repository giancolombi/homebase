import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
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
import { monthLabel, monthOf } from "@/lib/planning/dates";
import type { Dashboard } from "@/lib/planning/model";

import BudgetDialog from "./BudgetDialog";
import { EmptyNote, Section, Stat, SubHeading } from "./shared";

export default function PeriodSection({ d }: { d: Dashboard }) {
  const [budgetOpen, setBudgetOpen] = useState(false);
  const { period, periodLastYear, ytd, ytdLastYear, budget, periods } = d;
  const periodLabel = period.range.label;
  const stillRunning = periods.primary.end > periods.today;
  // Say so when last year's figures only cover part of the period.
  const comparisonIncomplete =
    !!d.dataSince && d.dataSince > monthOf(periods.comparison.start);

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
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">Spent</TableHead>
                <TableHead className="text-right">Budget</TableHead>
                <TableHead className="hidden w-32 md:table-cell" />
                <TableHead className="text-right">
                  {periodLastYear.range.label}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {budget.rows.map((row) => (
                <TableRow key={row.id} data-testid={`budget-row-${row.id}`}>
                  <TableCell>
                    <span className="text-sm">{row.label}</span>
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
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {money(row.actual)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">
                    {row.budget > 0 ? money(row.budget) : "–"}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {row.budget > 0 && (
                      <Progress
                        value={Math.min((row.actual / row.budget) * 100, 100)}
                        aria-label={`${row.label}: ${money(row.actual)} of ${money(row.budget)}`}
                        className="h-2"
                      />
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">
                    {money(row.lastYear)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell>Total</TableCell>
                <TableCell className="text-right tabular-nums">
                  {money(budget.totalActual)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {budget.totalBudget > 0 ? money(budget.totalBudget) : "–"}
                </TableCell>
                <TableCell className="hidden md:table-cell" />
                <TableCell className="text-right tabular-nums">
                  {money(budget.totalLastYear)}
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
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
