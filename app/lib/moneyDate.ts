import { format, parseISO, startOfMonth, subMonths } from "date-fns";

import type { BudgetRow } from "@/lib/planning/cashflow";
import type { Dashboard } from "@/lib/planning/model";
import type { MoneyDate, MoneyNumbers } from "@/types/moneyDate";

// The monthly money date, in words and a few numbers. It looks at the last
// month that has finished. Everything shown comes from what the family
// already keeps in Finance.

/** The month a money date held on `today` is about: YYYY-MM-01. */
export function lastFullMonth(today: string): string {
  return format(startOfMonth(subMonths(parseISO(today), 1)), "yyyy-MM-dd");
}

/** "November 2026" for 2026-11-01. */
export const monthName = (month: string) =>
  format(parseISO(month), "MMMM yyyy");

/** This month's money date if it was done, and the one before it. */
export function thisAndLast(
  dates: MoneyDate[],
  month: string,
): { thisMonth: MoneyDate | null; last: MoneyDate | null } {
  const earlier = dates
    .filter((d) => d.month < month)
    .sort((a, b) => b.month.localeCompare(a.month));
  return {
    thisMonth: dates.find((d) => d.month === month) ?? null,
    last: earlier[0] ?? null,
  };
}

type Headline = Pick<Dashboard, "netWorth" | "period" | "leftover"> & {
  emergency: Pick<Dashboard["emergency"], "monthsCovered">;
  business: Pick<NonNullable<Dashboard["business"]>, "cashOnHand"> | null;
};

/** The few numbers kept with a money date, as they stand now. */
export function headline(d: Headline): MoneyNumbers {
  return {
    netWorth: d.netWorth.netWorth,
    saved: d.period.saved,
    savingsRate: d.period.savingsRate,
    leftover: d.leftover,
    emergencyMonths: d.emergency.monthsCovered,
    businessCash: d.business?.cashOnHand ?? null,
  };
}

/** How much a number moved since last time, when both are known. */
export function sinceLast(
  now: number | null | undefined,
  then: number | null | undefined,
): number | null {
  if (typeof now !== "number" || typeof then !== "number") return null;
  return now - then;
}

/** The categories that went over their budget, the biggest overspend first. */
export function overBudget(
  rows: BudgetRow[],
  limit = 3,
): { label: string; over: number }[] {
  return rows
    .filter((r) => r.budget > 0 && r.actual - r.budget >= 1)
    .map((r) => ({ label: r.label, over: r.actual - r.budget }))
    .sort((a, b) => b.over - a.over)
    .slice(0, limit);
}
