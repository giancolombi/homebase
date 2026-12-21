// Accounts as the money dashboard sees them: each one belongs to the
// household or the business, sits in a plain-English group, and has a
// balance history we can either read or rebuild.

import type { BankAccount, Transaction } from "@/types/family";
import type { AccountGroup, AccountMeta, MoneyScope } from "@/types/planning";
import {
  dayOf,
  lastDayOfMonth,
  lastMonths,
  monthLabel,
  monthOf,
} from "./dates";

export interface PlanAccount {
  id: string;
  name: string;
  institution: string;
  /** For debts this is the amount owed, as a positive number. */
  balance: number;
  scope: MoneyScope;
  group: AccountGroup;
  isDebt: boolean;
  apr?: number;
  minPayment?: number;
  mask?: string;
  plaidLinked: boolean;
  accountType?: string;
  accountSubtype?: string;
  monthlyBalances: { month: string; balance: number }[];
}

export const GROUP_LABELS: Record<AccountGroup, string> = {
  cash: "Cash",
  hysa: "High-yield savings",
  brokerage: "Brokerage",
  retirement: "Retirement",
  education: "Education",
  other: "Other",
  debt: "Debt",
};

/** Asset groups in the order the dashboard lists them. */
export const ASSET_GROUPS: AccountGroup[] = [
  "cash",
  "hysa",
  "brokerage",
  "retirement",
  "education",
  "other",
];

// Whole words only, so "Simple Checking" or "Kira's account" don't match.
const RETIREMENT =
  /\b(401\w?|403\w?|457\w?|ira|roth|pension|retirement|keogh|tsp)\b|40[13]\([abk]\)/i;
const EDUCATION = /\b(529|education|coverdell|esa)\b/i;
const HIGH_YIELD = /high.?yield|hysa|money market|online savings/i;
const DEBT_NAME = /credit card|mortgage|loan|line of credit|heloc/i;

/** Best guess at the group from what the bank told us (or the name). */
export function inferGroup(account: {
  name: string;
  accountType?: string;
  accountSubtype?: string;
}): AccountGroup {
  const type = (account.accountType ?? "").toLowerCase();
  const subtype = (account.accountSubtype ?? "").toLowerCase();
  const name = account.name;

  if (type === "credit" || type === "loan") return "debt";
  if (type === "investment") {
    if (EDUCATION.test(subtype)) return "education";
    if (RETIREMENT.test(subtype)) return "retirement";
    if (subtype === "hsa") return "other";
    return "brokerage";
  }
  if (type === "depository") {
    if (subtype === "money market" || HIGH_YIELD.test(name)) return "hysa";
    if (subtype === "cd" || subtype === "hsa") return "other";
    return "cash";
  }
  // Manual accounts: go by the name.
  if (!type) {
    if (DEBT_NAME.test(name)) return "debt";
    if (EDUCATION.test(name)) return "education";
    if (RETIREMENT.test(name)) return "retirement";
    if (/brokerage|invest/i.test(name)) return "brokerage";
    if (HIGH_YIELD.test(name)) return "hysa";
    return "cash";
  }
  return "other";
}

export function resolveAccounts(
  bankAccounts: BankAccount[],
  metas: AccountMeta[],
): PlanAccount[] {
  const metaById = new Map(metas.map((m) => [m.accountId, m]));
  return bankAccounts.map((a) => {
    const meta = metaById.get(a.id);
    const group = meta?.group ?? inferGroup(a);
    return {
      id: a.id,
      name: a.name,
      institution: a.institution,
      // Banks report money owed as a positive balance; manual debts may
      // have been typed in as negative. Either way, owed is positive here.
      balance: group === "debt" ? Math.abs(a.balance) : a.balance,
      scope: meta?.scope ?? "household",
      group,
      isDebt: group === "debt",
      // What we typed in wins; otherwise what the lender reports.
      apr: meta?.apr ?? a.interestRate,
      minPayment: meta?.minPayment ?? a.minimumPayment,
      mask: a.mask,
      plaidLinked: !!a.plaidLinked,
      accountType: a.accountType,
      accountSubtype: a.accountSubtype,
      monthlyBalances: a.monthlyBalances ?? [],
    };
  });
}

export interface NetWorth {
  assets: number;
  debts: number;
  netWorth: number;
}

export function netWorthNow(accounts: PlanAccount[]): NetWorth {
  let assets = 0;
  let debts = 0;
  for (const a of accounts) {
    if (a.isDebt) debts += a.balance;
    else assets += a.balance;
  }
  return { assets, debts, netWorth: assets - debts };
}

/** Money we can reach quickly: cash and high-yield savings. */
export function quickCash(accounts: PlanAccount[]): number {
  return accounts
    .filter((a) => a.group === "cash" || a.group === "hysa")
    .reduce((sum, a) => sum + a.balance, 0);
}

// ---- Balance history ------------------------------------------------------

interface AccountHistory {
  account: PlanAccount;
  /** Transaction amounts by day, for rebuilding past balances. */
  byDay: [string, number][];
  earliestTx: string | null;
  recorded: Map<string, number>;
  earliestRecorded: string | null;
}

function buildHistory(
  account: PlanAccount,
  transactions: Transaction[],
): AccountHistory {
  const byDay = transactions
    .filter((t) => t.accountId === account.id)
    .map((t) => [dayOf(t.date), t.amount] as [string, number])
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const recorded = new Map(
    account.monthlyBalances.map((m) => [
      m.month,
      account.isDebt ? Math.abs(m.balance) : m.balance,
    ]),
  );
  const months = [...recorded.keys()].sort();
  return {
    account,
    byDay,
    earliestTx: byDay.length ? byDay[0][0] : null,
    recorded,
    earliestRecorded: months.length ? months[0] : null,
  };
}

/** First day we know anything about this account, or null. */
function knownFrom(history: AccountHistory): string | null {
  const fromRecord = history.earliestRecorded
    ? `${history.earliestRecorded}-01`
    : null;
  if (history.earliestTx && fromRecord) {
    return history.earliestTx < fromRecord ? history.earliestTx : fromRecord;
  }
  return history.earliestTx ?? fromRecord;
}

/**
 * The account's balance at the end of `day`.
 *
 * With transactions we rebuild it by undoing everything after that day.
 * Without them we use the balance recorded for that month. Before the first
 * thing we know, the earliest known balance is carried back.
 */
function balanceAt(
  history: AccountHistory,
  day: string,
  today: string,
): number {
  const { account, byDay, recorded } = history;
  if (day >= today) return account.balance;

  if (byDay.length) {
    const from = history.earliestTx!;
    const cutoff = day < from ? from : day;
    // Undo every transaction after the cutoff. When the day is before our
    // first transaction, that first day's movements are kept (flat carry).
    let after = 0;
    for (const [txDay, amount] of byDay) {
      if (txDay > cutoff) after += amount;
    }
    // Money in raises an asset and lowers a debt; undoing reverses that.
    return account.isDebt ? account.balance + after : account.balance - after;
  }

  const month = monthOf(day);
  if (recorded.has(month)) return recorded.get(month)!;
  // Nearest earlier record, else the earliest record, else today's balance.
  const months = [...recorded.keys()].sort();
  const earlier = months.filter((m) => m <= month);
  if (earlier.length) return recorded.get(earlier[earlier.length - 1])!;
  if (months.length) return recorded.get(months[0])!;
  return account.balance;
}

export interface NetWorthPoint {
  month: string;
  label: string;
  /** Null for months before we have any data. */
  netWorth: number | null;
}

export interface NetWorthHistory {
  points: NetWorthPoint[];
  /** First month with real data, or null when there is none. */
  since: string | null;
  /** Net worth at the end of any day (null before our data starts). */
  at: (day: string) => number | null;
}

export function netWorthHistory(
  accounts: PlanAccount[],
  transactions: Transaction[],
  today: string,
  months = 24,
): NetWorthHistory {
  const histories = accounts.map((a) => buildHistory(a, transactions));
  const starts = histories
    .map(knownFrom)
    .filter((d): d is string => !!d)
    .sort();
  const since = starts.length ? starts[0] : null;

  const at = (day: string): number | null => {
    if (!accounts.length || !since || day < since) return null;
    let total = 0;
    for (const h of histories) {
      const value = balanceAt(h, day, today);
      total += h.account.isDebt ? -value : value;
    }
    return total;
  };

  const points = lastMonths(today, months).map((month) => {
    const monthEnd = lastDayOfMonth(month);
    const day = monthEnd > today ? today : monthEnd;
    return { month, label: monthLabel(month), netWorth: at(day) };
  });

  return { points, since: since ? monthOf(since) : null, at };
}
