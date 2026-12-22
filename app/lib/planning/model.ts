// Builds everything the money dashboard shows from the raw accounts,
// transactions and saved planning records. Pure: same inputs, same output.

import type { BankAccount, FamilyMember, Transaction } from "@/types/family";
import type {
  AccountGroup,
  AccountMeta,
  BudgetLine,
  Goal,
  PlanSettings,
  PlannedCost,
  ProtectionItem,
  ProtectionStatus,
  SnapshotNumbers,
} from "@/types/planning";
import { subDays } from "date-fns";

import { money } from "@/lib/labels";
import {
  ASSET_GROUPS,
  GROUP_LABELS,
  netWorthHistory,
  netWorthNow,
  quickCash,
  resolveAccounts,
} from "./accounts";
import type { NetWorth, NetWorthPoint, PlanAccount } from "./accounts";
import {
  compareToBudget,
  emergencyFund,
  monthlyAverage,
  payeesByCategory,
  summarize,
  upcomingCosts,
} from "./cashflow";
import type {
  BudgetComparison,
  EmergencyFund,
  MonthlyAverage,
  PayeeSpend,
  PeriodSummary,
  UpcomingCost,
} from "./cashflow";
import { classifyTransactions } from "./classify";
import type { Flow } from "./classify";
import {
  addMonthsToMonth,
  fullMonthsBefore,
  getPeriods,
  inRange,
  monthLabel,
  monthOf,
  parseDay,
  toDay,
} from "./dates";
import type { Periods, ViewMode } from "./dates";
import { STATUS_LABELS, fundingPlan, goalProgress } from "./goals";
import type { FundingPlan, GoalProgress } from "./goals";

export interface DashboardInput {
  bankAccounts: BankAccount[];
  transactions: Transaction[];
  members: FamilyMember[];
  metas: AccountMeta[];
  budgets: BudgetLine[];
  goals: { id: string; data: Goal }[];
  plannedCosts: { id: string; data: PlannedCost }[];
  protection: ProtectionItem[];
  settings: PlanSettings;
  mode: ViewMode;
  today: Date;
}

export interface AccountGroupView {
  group: AccountGroup;
  label: string;
  total: number;
  accounts: PlanAccount[];
}

export interface ProtectionRow {
  key: string;
  label: string;
  section: "Insurance" | "Wills and guardianship" | "Beneficiaries";
  status: ProtectionStatus;
  detail?: string;
  coverageAmount?: number;
  lastReviewed?: string;
  /** Not reviewed in the last 12 months (or never). */
  overdue: boolean;
}

export interface BusinessView {
  accounts: PlanAccount[];
  period: PeriodSummary;
  lastYear: PeriodSummary;
  /** revenue − costs */
  profit: number;
  profitLastYear: number;
  paidToHousehold: number;
  paidToHouseholdYtd: number;
  cashOnHand: number;
  payTarget: number | null;
  /** paidToHouseholdYtd ÷ payTarget, or null without a target. */
  payProgress: number | null;
}

/** How a dismissed "Worth a talk" line is remembered: for one year. */
export function flagKey(id: string, year: number): string {
  return `${id}@${year}`;
}

function listNames(names: string[]): string {
  return names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export interface Flag {
  id: string;
  /** "talk" = worth a conversation; "note" = good to know. */
  level: "talk" | "note";
  title: string;
  detail: string;
}

export interface Dashboard {
  periods: Periods;
  accounts: PlanAccount[];
  household: PlanAccount[];
  netWorth: NetWorth;
  trend: NetWorthPoint[];
  /** First month we have data for ("YYYY-MM"), or null. */
  dataSince: string | null;
  groups: AccountGroupView[];
  debts: PlanAccount[];
  emergency: EmergencyFund;
  period: PeriodSummary;
  periodLastYear: PeriodSummary;
  budget: BudgetComparison;
  /** Who the period's spending went to, by budget category. */
  periodPayees: Record<string, PayeeSpend[]>;
  netWorthChange: number | null;
  ytd: PeriodSummary;
  ytdLastYear: PeriodSummary;
  threeMonths: MonthlyAverage;
  twelveMonths: MonthlyAverage;
  /** The monthly leftover that funds goals (three-month average). */
  leftover: number;
  /** Big costs the family listed for the next 12 months. */
  upcoming: UpcomingCost[];
  upcomingTotal: number;
  /**
   * Bills spotted in last year's history that may come round again. Only a
   * suggestion: not in `upcoming` or its total until the family adds one.
   */
  suggested: UpcomingCost[];
  activeGoals: GoalProgress[];
  closedGoals: GoalProgress[];
  funding: FundingPlan;
  protection: ProtectionRow[];
  business: BusinessView | null;
  /** "Worth a talk" lines, without the ones dismissed this year. */
  flags: Flag[];
  /** How many lines the family dismissed this year. */
  dismissedFlags: number;
  hasTransactions: boolean;
}

const HIGH_INTEREST_APR = 8;
const IDLE_CASH_MONTHS = 2;
const IDLE_CASH_FLOOR = 1000;
const UNUSED_AFTER_DAYS = 90;

function monthsAgo(today: string, count: number): string {
  return `${addMonthsToMonth(monthOf(today), -count)}-${today.slice(8, 10)}`;
}

export function protectionRows(
  members: FamilyMember[],
  accounts: PlanAccount[],
  saved: ProtectionItem[],
  today: string,
): ProtectionRow[] {
  const savedByKey = new Map(saved.map((s) => [s.key, s]));
  const reviewCutoff = monthsAgo(today, 12);
  const rows: ProtectionRow[] = [];
  const add = (
    key: string,
    label: string,
    section: ProtectionRow["section"],
  ) => {
    const item = savedByKey.get(key);
    rows.push({
      key,
      label,
      section,
      status: item?.status ?? "missing",
      detail: item?.detail,
      coverageAmount: item?.coverageAmount,
      lastReviewed: item?.lastReviewed,
      overdue: !item?.lastReviewed || item.lastReviewed < reviewCutoff,
    });
  };

  const adults = members.filter((m) => m.role === "adult");
  const children = members.filter((m) => m.role === "child");
  const people = adults.length
    ? adults.map((m) => ({ id: m.id, suffix: ` for ${m.name}` }))
    : [{ id: "household", suffix: "" }];

  for (const p of people)
    add(`life:${p.id}`, `Life insurance${p.suffix}`, "Insurance");
  for (const p of people) {
    add(`disability:${p.id}`, `Disability insurance${p.suffix}`, "Insurance");
  }
  for (const p of people) {
    add(`will:${p.id}`, `Will${p.suffix}`, "Wills and guardianship");
  }
  if (children.length) {
    for (const c of children) {
      add(
        `guardian:${c.id}`,
        `Guardianship for ${c.name}`,
        "Wills and guardianship",
      );
    }
  } else {
    add(
      "guardian:children",
      "Guardianship for our children",
      "Wills and guardianship",
    );
  }
  for (const a of accounts.filter((x) => !x.isDebt)) {
    add(`beneficiary:${a.id}`, `Beneficiary on ${a.name}`, "Beneficiaries");
  }
  return rows;
}

function buildFlags(args: {
  flows: Flow[];
  household: PlanAccount[];
  accounts: PlanAccount[];
  transactions: Transaction[];
  threeMonths: MonthlyAverage;
  emergency: EmergencyFund;
  funding: FundingPlan;
  period: PeriodSummary;
  protection: ProtectionRow[];
  dataSince: string | null;
  today: string;
}): Flag[] {
  const flags: Flag[] = [];
  const { today } = args;

  // High-interest debt, and debts with no rate entered. Several debts with
  // no rate make one line, not one each.
  const debts = args.accounts.filter((a) => a.isDebt && a.balance > 0);
  const noRate = debts.filter((d) => d.apr === undefined);
  if (noRate.length > 0) {
    flags.push({
      id: `apr-missing:${noRate.map((d) => d.id).join("+")}`,
      level: "note",
      title:
        noRate.length === 1
          ? `Add the interest rate for ${noRate[0].name}`
          : `Add the interest rate for ${noRate.length} debts`,
      detail: `${
        noRate.length === 1 ? "" : `${listNames(noRate.map((d) => d.name))}. `
      }Without it we can't tell which debt to pay down first.`,
    });
  }
  for (const debt of debts) {
    if (debt.apr !== undefined && debt.apr >= HIGH_INTEREST_APR) {
      flags.push({
        id: `high-apr:${debt.id}`,
        level: "talk",
        title: `${debt.name} charges ${debt.apr}% interest`,
        detail: `At ${money(debt.balance)} owed, that is about ${money(
          (debt.balance * debt.apr) / 100,
        )} a year in interest.`,
      });
    }
  }

  // Fees over the last 12 months.
  const yearWindow = fullMonthsBefore(today, 12);
  const feeWindow = { ...yearWindow, end: today };
  const fees = args.flows
    .filter(
      (f) =>
        f.kind === "spending" &&
        f.category === "fees" &&
        inRange(f.day, feeWindow),
    )
    .reduce((sum, f) => sum + f.value, 0);
  if (fees >= 1) {
    flags.push({
      id: "fees",
      level: "talk",
      title: `${money(fees)} in bank fees over the last 12 months`,
      detail: "Overdraft, maintenance and ATM fees can usually be avoided.",
    });
  }

  // Idle cash: everyday cash well beyond a couple of months of spending.
  const monthlySpend = args.threeMonths.fixedBills + args.threeMonths.flexible;
  const everydayCash = args.household
    .filter((a) => a.group === "cash")
    .reduce((sum, a) => sum + a.balance, 0);
  const idle = everydayCash - monthlySpend * IDLE_CASH_MONTHS;
  if (monthlySpend > 0 && idle >= IDLE_CASH_FLOOR) {
    flags.push({
      id: "idle-cash",
      level: "talk",
      title: `About ${money(idle)} of cash is sitting idle`,
      detail: `That is what's in everyday accounts beyond ${IDLE_CASH_MONTHS} months of spending. It could earn more in high-yield savings or go toward a goal.`,
    });
  }

  // Accounts that used to be active and have gone quiet.
  const quietCutoff = toDay(subDays(parseDay(today), UNUSED_AFTER_DAYS));
  const lastActivity = new Map<string, string>();
  for (const t of args.transactions) {
    const day = t.date.slice(0, 10);
    const seen = lastActivity.get(t.accountId);
    if (!seen || day > seen) lastActivity.set(t.accountId, day);
  }
  const quiet = args.accounts.filter((account) => {
    const last = lastActivity.get(account.id);
    return last !== undefined && last < quietCutoff;
  });
  if (quiet.length > 0) {
    const since = (id: string) => monthLabel(monthOf(lastActivity.get(id)!));
    flags.push({
      id: `unused:${quiet.map((a) => a.id).join("+")}`,
      level: "note",
      title:
        quiet.length === 1
          ? `${quiet[0].name} hasn't been used since ${since(quiet[0].id)}`
          : `${quiet.length} accounts haven't been used in over ${Math.round(
              UNUSED_AFTER_DAYS / 30,
            )} months`,
      detail: `${
        quiet.length === 1
          ? ""
          : `${listNames(quiet.map((a) => `${a.name} (since ${since(a.id)})`))}. `
      }If you no longer need ${
        quiet.length === 1 ? "it" : "them"
      }, closing ${quiet.length === 1 ? "it" : "them"} is one less thing to watch.`,
    });
  }

  if (!args.funding.fits) {
    flags.push({
      id: "goals-over",
      level: "talk",
      title: `Goals need ${money(args.funding.shortfall)} a month more than is left over`,
      detail: "See the suggested funding order in the goals tracker.",
    });
  }

  if (
    args.emergency.monthsCovered !== null &&
    args.emergency.monthsCovered < 3
  ) {
    flags.push({
      id: "emergency-low",
      level: "talk",
      title: `Emergency fund covers ${args.emergency.monthsCovered.toFixed(1)} months`,
      detail: "Three to six months of essential costs is the usual aim.",
    });
  }

  if (args.period.income > 0 && args.period.saved < 0) {
    flags.push({
      id: "overspent",
      level: "talk",
      title: `Spending was ${money(-args.period.saved)} more than take-home pay in ${args.period.range.label}`,
      detail: "Worth a look at the biggest overspends below.",
    });
  }

  const overdue = args.protection.filter(
    (p) => p.overdue || p.status !== "done",
  ).length;
  if (overdue > 0) {
    flags.push({
      id: "protection",
      level: "note",
      title: `${overdue} protection ${overdue === 1 ? "item needs" : "items need"} attention`,
      detail: "Missing, out of date, or not reviewed in the last 12 months.",
    });
  }

  if (
    args.dataSince &&
    args.dataSince > addMonthsToMonth(monthOf(today), -12)
  ) {
    flags.push({
      id: "short-history",
      level: "note",
      title: `Transactions only go back to ${monthLabel(args.dataSince)}`,
      detail: "Comparisons with last year fill in as more history builds up.",
    });
  }

  return flags;
}

export function buildDashboard(input: DashboardInput): Dashboard {
  const today = toDay(input.today);
  const periods = getPeriods(input.mode, input.today);
  const accounts = resolveAccounts(input.bankAccounts, input.metas);
  const household = accounts.filter((a) => a.scope === "household");
  const businessAccounts = accounts.filter((a) => a.scope === "business");
  const flows = classifyTransactions(
    input.transactions,
    accounts,
    input.settings.categoryByPayee,
  );

  const householdTx = input.transactions.filter((t) =>
    household.some((a) => a.id === t.accountId),
  );
  const history = netWorthHistory(household, householdTx, today, 24);

  const groups: AccountGroupView[] = ASSET_GROUPS.map((group) => {
    const members = household.filter((a) => a.group === group);
    return {
      group,
      label: GROUP_LABELS[group],
      total: members.reduce((sum, a) => sum + a.balance, 0),
      accounts: members,
    };
  }).filter((g) => g.accounts.length > 0);

  // Highest interest rate first; debts with no rate entered go last.
  const debts = household
    .filter((a) => a.isDebt)
    .sort((a, b) => (b.apr ?? -1) - (a.apr ?? -1) || b.balance - a.balance);

  const threeMonths = monthlyAverage(flows, today, 3);
  const twelveMonths = monthlyAverage(flows, today, 12);
  // Essential costs: prefer a full year's average when we have one.
  const essentialMonthly =
    twelveMonths.monthsWithData >= 6
      ? twelveMonths.essential
      : threeMonths.essential;
  const emergency = emergencyFund(quickCash(household), essentialMonthly);

  const period = summarize(flows, periods.primary, "household");
  const periodLastYear = summarize(flows, periods.comparison, "household");
  const ytd = summarize(flows, periods.ytd, "household");
  const ytdLastYear = summarize(flows, periods.ytdComparison, "household");
  const budget = compareToBudget(period, periodLastYear, input.budgets, today);

  const periodEnd = periods.primary.end < today ? periods.primary.end : today;
  const dayBeforeStart = toDay(subDays(parseDay(periods.primary.start), 1));
  const endWorth = history.at(periodEnd);
  const startWorth = history.at(dayBeforeStart);
  const netWorthChange =
    endWorth !== null && startWorth !== null ? endWorth - startWorth : null;

  const costs = upcomingCosts(
    flows,
    input.plannedCosts,
    today,
    "household",
    input.settings.hiddenCosts,
  );
  const upcoming = costs.filter((c) => c.source === "ours");
  const suggested = costs.filter((c) => c.source === "expected");

  const allGoals = input.goals.map((g) =>
    goalProgress(g.id, g.data, accounts, today),
  );
  const activeGoals = allGoals.filter((g) => g.goal.state === "active");
  const closedGoals = allGoals.filter((g) => g.goal.state !== "active");
  const funding = fundingPlan(activeGoals, threeMonths.leftover);

  const protection = protectionRows(
    input.members,
    accounts,
    input.protection,
    today,
  );

  let business: BusinessView | null = null;
  if (businessAccounts.length) {
    const bizPeriod = summarize(flows, periods.primary, "business");
    const bizLastYear = summarize(flows, periods.comparison, "business");
    const bizYtd = summarize(flows, periods.ytd, "business");
    const payTarget =
      input.settings.businessPayTarget && input.settings.businessPayTarget > 0
        ? input.settings.businessPayTarget
        : null;
    business = {
      accounts: businessAccounts,
      period: bizPeriod,
      lastYear: bizLastYear,
      profit: bizPeriod.income - bizPeriod.spending,
      profitLastYear: bizLastYear.income - bizLastYear.spending,
      paidToHousehold: bizPeriod.ownerDraws,
      paidToHouseholdYtd: bizYtd.ownerDraws,
      cashOnHand: quickCash(businessAccounts),
      payTarget,
      payProgress: payTarget ? bizYtd.ownerDraws / payTarget : null,
    };
  }

  const allFlags = buildFlags({
    flows,
    household,
    accounts,
    transactions: input.transactions,
    threeMonths,
    emergency,
    funding,
    period,
    protection,
    dataSince: history.since,
    today,
  });
  const hiddenFlags = new Set(input.settings.hiddenFlags ?? []);
  const flags = allFlags.filter(
    (f) => !hiddenFlags.has(flagKey(f.id, periods.currentYear)),
  );

  return {
    periods,
    accounts,
    household,
    netWorth: netWorthNow(household),
    trend: history.points,
    dataSince: history.since,
    groups,
    debts,
    emergency,
    period,
    periodLastYear,
    budget,
    periodPayees: payeesByCategory(flows, periods.primary, "household"),
    netWorthChange,
    ytd,
    ytdLastYear,
    threeMonths,
    twelveMonths,
    leftover: threeMonths.leftover,
    upcoming,
    upcomingTotal: upcoming.reduce((sum, c) => sum + c.amount, 0),
    suggested,
    activeGoals,
    closedGoals,
    funding,
    protection,
    business,
    flags,
    dismissedFlags: allFlags.length - flags.length,
    hasTransactions: flows.length > 0,
  };
}

/** Every headline number, frozen for a year-end snapshot. */
export function snapshotNumbers(
  input: Omit<DashboardInput, "mode">,
): SnapshotNumbers {
  const d = buildDashboard({ ...input, mode: "annual" });
  return {
    netWorth: d.netWorth.netWorth,
    assets: d.netWorth.assets,
    debts: d.netWorth.debts,
    accounts: d.accounts.map((a) => ({
      name: a.name,
      group: GROUP_LABELS[a.group],
      scope: a.scope,
      balance: a.isDebt ? -a.balance : a.balance,
    })),
    emergencyFund: {
      quickCash: d.emergency.quickCash,
      monthsCovered: d.emergency.monthsCovered,
    },
    year: {
      takeHome: d.period.income,
      spending: d.period.spending,
      saved: d.period.saved,
      savingsRate: d.period.savingsRate,
      netWorthChange: d.netWorthChange,
      spendingByCategory: d.budget.rows.map((r) => ({
        category: r.label,
        actual: r.actual,
        budget: r.budget,
      })),
    },
    monthly: {
      takeHome: d.threeMonths.takeHome,
      fixedBills: d.threeMonths.fixedBills,
      flexible: d.threeMonths.flexible,
      leftover: d.leftover,
    },
    goals: d.activeGoals.map((g) => ({
      name: g.goal.name,
      targetAmount: g.goal.targetAmount,
      amountNow: g.amountNow,
      monthlyNeeded: g.monthlyNeeded,
      status: STATUS_LABELS[g.status],
    })),
    protection: d.protection.map((p) => ({ label: p.label, status: p.status })),
    business: {
      revenue: d.business?.period.income ?? 0,
      costs: d.business?.period.spending ?? 0,
      profit: d.business?.profit ?? 0,
      paidToHousehold: d.business?.paidToHousehold ?? 0,
      cashOnHand: d.business?.cashOnHand ?? 0,
      payTarget: d.business?.payTarget ?? null,
    },
  };
}
