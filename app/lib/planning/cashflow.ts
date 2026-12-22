// Period summaries, monthly averages, budget comparison and upcoming costs.

import type { BudgetLine, MoneyScope, PlannedCost } from "@/types/planning";
import { BUDGET_CATEGORIES, budgetCategory, payeeKeyOf } from "./classify";
import type { Flow } from "./classify";
import {
  addMonthsToMonth,
  fullMonthsBefore,
  inRange,
  monthLabel,
  monthOf,
  monthsElapsed,
} from "./dates";
import type { DateRange } from "./dates";

export interface PeriodSummary {
  range: DateRange;
  /** Take-home pay (household) or revenue (business). */
  income: number;
  /** Total spending (household) or costs (business), net of refunds. */
  spending: number;
  fixed: number;
  flexible: number;
  essential: number;
  /** income − spending */
  saved: number;
  /** saved ÷ income, or null when there was no income. */
  savingsRate: number | null;
  byCategory: Record<string, number>;
  /** Income that came from the family business (household only). */
  fromBusiness: number;
  /** What the business paid the household (business only). */
  ownerDraws: number;
  transactionCount: number;
}

export function summarize(
  flows: Flow[],
  range: DateRange,
  scope: MoneyScope,
): PeriodSummary {
  const summary: PeriodSummary = {
    range,
    income: 0,
    spending: 0,
    fixed: 0,
    flexible: 0,
    essential: 0,
    saved: 0,
    savingsRate: null,
    byCategory: {},
    fromBusiness: 0,
    ownerDraws: 0,
    transactionCount: 0,
  };
  for (const flow of flows) {
    if (flow.scope !== scope || !inRange(flow.day, range)) continue;
    summary.transactionCount += 1;
    if (flow.kind === "income") {
      summary.income += flow.value;
      if (flow.fromBusiness) summary.fromBusiness += flow.value;
    } else if (flow.kind === "owner_draw") {
      summary.ownerDraws += flow.value;
    } else if (flow.kind === "spending") {
      const category = budgetCategory(flow.category);
      summary.spending += flow.value;
      summary.byCategory[category.id] =
        (summary.byCategory[category.id] ?? 0) + flow.value;
      if (category.fixed) summary.fixed += flow.value;
      else summary.flexible += flow.value;
      if (category.essential) summary.essential += flow.value;
    }
  }
  summary.saved = summary.income - summary.spending;
  summary.savingsRate =
    summary.income > 0 ? summary.saved / summary.income : null;
  return summary;
}

export interface MonthlyAverage {
  /** Months asked for (3 or 12). */
  months: number;
  /** Months we actually have transactions for, at most `months`. */
  monthsWithData: number;
  takeHome: number;
  fixedBills: number;
  flexible: number;
  essential: number;
  /** takeHome − fixedBills − flexible */
  leftover: number;
  fixedByCategory: { id: string; label: string; amount: number }[];
}

/** Monthly averages over the last `months` full calendar months. */
export function monthlyAverage(
  flows: Flow[],
  today: string,
  months: number,
  scope: MoneyScope = "household",
): MonthlyAverage {
  const window = fullMonthsBefore(today, months);
  const inWindow = flows.filter(
    (f) => f.scope === scope && inRange(f.day, window),
  );
  // Average over the months that actually have data, so three months of
  // history isn't diluted across twelve.
  const monthsSeen = new Set(inWindow.map((f) => monthOf(f.day)));
  const earliest = [...monthsSeen].sort()[0];
  let monthsWithData = 0;
  if (earliest) {
    let cursor = earliest;
    const end = monthOf(window.end);
    while (cursor <= end) {
      monthsWithData += 1;
      cursor = addMonthsToMonth(cursor, 1);
    }
  }
  const divisor = Math.max(monthsWithData, 1);
  const total = summarize(inWindow, window, scope);

  const fixedByCategory = BUDGET_CATEGORIES.filter((c) => c.fixed).map((c) => ({
    id: c.id,
    label: c.label,
    amount: (total.byCategory[c.id] ?? 0) / divisor,
  }));

  const takeHome = total.income / divisor;
  const fixedBills = total.fixed / divisor;
  const flexible = total.flexible / divisor;
  return {
    months,
    monthsWithData,
    takeHome,
    fixedBills,
    flexible,
    essential: total.essential / divisor,
    leftover: takeHome - fixedBills - flexible,
    fixedByCategory,
  };
}

export interface BudgetRow {
  id: string;
  label: string;
  actual: number;
  /** Monthly budget scaled to the period; 0 when no budget is set. */
  budget: number;
  /** actual − budget (positive = overspent); null without a budget. */
  difference: number | null;
  lastYear: number;
  flag: "over" | "under" | null;
}

export interface BudgetComparison {
  rows: BudgetRow[];
  totalActual: number;
  totalBudget: number;
  totalLastYear: number;
  /** Months the budget was scaled by. */
  months: number;
  hasBudget: boolean;
}

/** How many of the biggest overspends and underspends to flag. */
const FLAG_COUNT = 3;
export interface PayeeSpend {
  /** How the payee is recognised: see `payeeKeyOf`. Empty when unnamed. */
  key: string;
  name: string;
  total: number;
}

/** Who the spending in each category went to, biggest first. */
export function payeesByCategory(
  flows: Flow[],
  range: DateRange,
  scope: MoneyScope,
): Record<string, PayeeSpend[]> {
  const byCategory = new Map<string, Map<string, PayeeSpend>>();
  for (const flow of flows) {
    if (flow.kind !== "spending" || flow.scope !== scope) continue;
    if (!inRange(flow.day, range)) continue;
    const category = budgetCategory(flow.category).id;
    if (!byCategory.has(category)) byCategory.set(category, new Map());
    const payees = byCategory.get(category)!;
    const key = payeeKeyOf(flow.tx);
    const payee = payees.get(key) ?? {
      key,
      name: flow.tx.merchantName || flow.tx.description || "No name",
      total: 0,
    };
    payee.total += flow.value;
    payees.set(key, payee);
  }
  return Object.fromEntries(
    [...byCategory].map(([category, payees]) => [
      category,
      [...payees.values()].sort((a, b) => b.total - a.total),
    ]),
  );
}

/** Ignore differences smaller than this (dollars) when flagging. */
const FLAG_FLOOR = 25;

export function compareToBudget(
  period: PeriodSummary,
  lastYear: PeriodSummary,
  budgets: BudgetLine[],
  today: string,
): BudgetComparison {
  const months = monthsElapsed(period.range, today);
  const monthly = new Map(budgets.map((b) => [b.category, b.monthlyAmount]));

  const rows: BudgetRow[] = BUDGET_CATEGORIES.map((c) => {
    const actual = period.byCategory[c.id] ?? 0;
    const budget = (monthly.get(c.id) ?? 0) * months;
    return {
      id: c.id,
      label: c.label,
      actual,
      budget,
      difference: budget > 0 ? actual - budget : null,
      lastYear: lastYear.byCategory[c.id] ?? 0,
      flag: null as BudgetRow["flag"],
    };
  }).filter((r) => r.actual !== 0 || r.budget > 0 || r.lastYear !== 0);

  const withBudget = rows.filter((r) => r.difference !== null);
  [...withBudget]
    .filter((r) => r.difference! > FLAG_FLOOR)
    .sort((a, b) => b.difference! - a.difference!)
    .slice(0, FLAG_COUNT)
    .forEach((r) => (r.flag = "over"));
  [...withBudget]
    .filter((r) => r.difference! < -FLAG_FLOOR)
    .sort((a, b) => a.difference! - b.difference!)
    .slice(0, FLAG_COUNT)
    .forEach((r) => (r.flag = "under"));

  rows.sort((a, b) => b.actual - a.actual);

  return {
    rows,
    totalActual: rows.reduce((s, r) => s + r.actual, 0),
    totalBudget: rows.reduce((s, r) => s + r.budget, 0),
    totalLastYear: rows.reduce((s, r) => s + r.lastYear, 0),
    months,
    hasBudget: budgets.some((b) => b.monthlyAmount > 0),
  };
}

export interface EmergencyFund {
  quickCash: number;
  essentialMonthly: number;
  /** quickCash ÷ essentialMonthly, or null when costs are unknown. */
  monthsCovered: number | null;
}

export function emergencyFund(
  quickCashTotal: number,
  essentialMonthly: number,
): EmergencyFund {
  return {
    quickCash: quickCashTotal,
    essentialMonthly,
    monthsCovered:
      essentialMonthly > 0 ? quickCashTotal / essentialMonthly : null,
  };
}

export interface UpcomingCost {
  month: string;
  monthLabel: string;
  label: string;
  amount: number;
  /** "ours" was added by the family; "expected" was spotted in the history. */
  source: "ours" | "expected";
  /** Plan item id for costs the family added. */
  itemId?: string;
  /** For an expected cost: its payee and month of the year, "payee|MM". */
  key?: string;
  category?: string;
}

const DAY_MS = 86_400_000;
/** Payments closer together than this are a regular monthly bill. */
const MONTHLY_GAP_DAYS = 45;
/** A charge must be at least this big to count as a "big cost". */
const BIG_COST_FLOOR = 200;
/** Categories where a yearly or occasional bill usually comes back. */
const RECURRING_CATEGORIES = new Set([
  "insurance",
  "taxes",
  "subscriptions",
  "childcare",
  "education",
  "housing",
  "utilities",
]);

/**
 * Big costs to expect over the next 12 months: ones the family added, plus
 * bills from the last year that are not monthly (yearly premiums, taxes,
 * renewals) and so are likely to come round again. The second kind is a
 * guess: the dashboard only suggests it, and `hidden` lists the ones the
 * family has already added or dismissed.
 */
export function upcomingCosts(
  flows: Flow[],
  planned: { id: string; data: PlannedCost }[],
  today: string,
  scope: MoneyScope = "household",
  hidden: string[] = [],
): UpcomingCost[] {
  const thisMonth = monthOf(today);
  const horizon = addMonthsToMonth(thisMonth, 12);
  const costs: UpcomingCost[] = [];

  for (const { id, data } of planned) {
    let month = data.month;
    if (data.repeatsYearly) {
      while (month < thisMonth) month = addMonthsToMonth(month, 12);
    }
    if (month < thisMonth || month >= horizon) continue;
    costs.push({
      month,
      monthLabel: monthLabel(month),
      label: data.label,
      amount: data.amount,
      source: "ours",
      itemId: id,
      category: data.category,
    });
  }

  // History: group last year's spending by payee.
  const yearAgo = addMonthsToMonth(thisMonth, -12);
  const byPayee = new Map<string, Flow[]>();
  for (const flow of flows) {
    if (flow.scope !== scope || flow.kind !== "spending") continue;
    if (flow.value < BIG_COST_FLOOR) continue;
    const month = monthOf(flow.day);
    if (month < yearAgo || month > thisMonth) continue;
    const key = payeeKeyOf(flow.tx);
    if (!key) continue;
    if (!byPayee.has(key)) byPayee.set(key, []);
    byPayee.get(key)!.push(flow);
  }
  for (const group of byPayee.values()) {
    if (!RECURRING_CATEGORIES.has(group[0].category)) continue;
    // A bill that comes round every month or so is already in the monthly
    // cash flow — not a "big cost coming up". Judge by the gap between
    // payments, so it also holds with only a few months of history.
    const days = group.map((f) => Date.parse(f.day)).sort((x, y) => x - y);
    const gaps = days.slice(1).map((d, i) => (d - days[i]) / DAY_MS);
    if (gaps.some((gap) => gap < MONTHLY_GAP_DAYS)) continue;
    // Paid once, and too recently to tell whether it will be monthly.
    const sinceLast = (Date.parse(today) - days[days.length - 1]) / DAY_MS;
    if (days.length === 1 && sinceLast < MONTHLY_GAP_DAYS) continue;
    for (const flow of group) {
      const month = addMonthsToMonth(monthOf(flow.day), 12);
      if (month < thisMonth || month >= horizon) continue;
      const key = `${payeeKeyOf(flow.tx)}|${month.slice(5)}`;
      if (hidden.includes(key)) continue;
      costs.push({
        month,
        monthLabel: monthLabel(month),
        label: flow.tx.merchantName || flow.tx.description,
        amount: flow.value,
        source: "expected",
        category: budgetCategory(flow.category).label,
        key,
      });
    }
  }

  return costs.sort((a, b) =>
    a.month === b.month ? b.amount - a.amount : a.month < b.month ? -1 : 1,
  );
}
