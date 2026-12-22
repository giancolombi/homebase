// Turns raw transactions into the few things a family plans around:
// take-home pay, spending by budget category, and money that only moved
// between our own accounts (which is neither).
//
// Homebase convention: a negative amount is money out, positive is money in.

import type { Transaction } from "@/types/family";
import type { MoneyScope } from "@/types/planning";
import type { PlanAccount } from "./accounts";
import { dayOf } from "./dates";

export interface BudgetCategory {
  id: string;
  label: string;
  /** A fixed bill: roughly the same every month and hard to skip. */
  fixed: boolean;
  /** Counted when sizing the emergency fund. */
  essential: boolean;
}

export const BUDGET_CATEGORIES: BudgetCategory[] = [
  { id: "housing", label: "Housing", fixed: true, essential: true },
  { id: "utilities", label: "Utilities", fixed: true, essential: true },
  { id: "insurance", label: "Insurance", fixed: true, essential: true },
  { id: "debt_payments", label: "Debt payments", fixed: true, essential: true },
  {
    id: "subscriptions",
    label: "Subscriptions",
    fixed: true,
    essential: false,
  },
  { id: "childcare", label: "Childcare", fixed: true, essential: true },
  { id: "groceries", label: "Groceries", fixed: false, essential: true },
  { id: "transport", label: "Transport", fixed: false, essential: true },
  { id: "health", label: "Health", fixed: false, essential: true },
  { id: "dining", label: "Dining out", fixed: false, essential: false },
  { id: "shopping", label: "Shopping", fixed: false, essential: false },
  {
    id: "entertainment",
    label: "Entertainment",
    fixed: false,
    essential: false,
  },
  { id: "travel", label: "Travel", fixed: false, essential: false },
  { id: "home", label: "Home upkeep", fixed: false, essential: false },
  {
    id: "personal_care",
    label: "Personal care",
    fixed: false,
    essential: false,
  },
  { id: "education", label: "Education", fixed: false, essential: false },
  { id: "giving", label: "Giving", fixed: false, essential: false },
  {
    id: "taxes",
    label: "Taxes and government",
    fixed: false,
    essential: false,
  },
  { id: "fees", label: "Bank fees", fixed: false, essential: false },
  { id: "other", label: "Everything else", fixed: false, essential: false },
];

const CATEGORY_BY_ID = new Map(BUDGET_CATEGORIES.map((c) => [c.id, c]));

export function budgetCategory(id: string): BudgetCategory {
  return CATEGORY_BY_ID.get(id) ?? CATEGORY_BY_ID.get("other")!;
}

const RX = {
  housing: /\b(rent|mortgage|hoa|property tax|landlord)\b/i,
  insurance:
    /insurance|geico|state farm|allstate|progressive|liberty mutual|usaa|aetna|cigna|humana|metlife|northwestern mutual/i,
  childcare:
    /daycare|day care|childcare|child care|preschool|montessori|nanny|kindercare|bright horizons|after.?school|babysit/i,
  subscriptions:
    /netflix|spotify|hulu|disney\+?|hbo|max\.com|apple\.com\/bill|icloud|youtube|prime video|amazon prime|audible|nytimes|new york times|dropbox|google one|google storage|adobe|microsoft 365|peloton|patreon|subscription|membership/i,
  groceries:
    /grocer|supermarket|whole foods|trader joe|safeway|kroger|costco|aldi|publix|wegmans|h-?e-?b|sprouts|food lion|giant|stop & shop|instacart/i,
  income: /payroll|paycheck|salary|direct dep|wages|income/i,
  transfer:
    /transfer|xfer|zelle|venmo|autopay|auto pay|e-?payment|payment thank you|online payment|pymt|withdrawal|deposit/i,
};

/**
 * The budget category a transaction belongs to, from the bank's detailed
 * category when there is one, then its broad category, then the wording.
 */
export function budgetCategoryFor(tx: Transaction): string {
  const detailed = (tx.categoryDetailed ?? "").toUpperCase();
  const primary = (tx.category ?? "").toUpperCase().replace(/[\s&]+/g, "_");
  const text = `${tx.merchantName ?? ""} ${tx.description ?? ""}`;

  if (detailed.includes("INSURANCE") || RX.insurance.test(text)) {
    return "insurance";
  }
  if (detailed.includes("CHILDCARE") || RX.childcare.test(text)) {
    return "childcare";
  }
  if (detailed.includes("MORTGAGE") || detailed.endsWith("_RENT")) {
    return "housing";
  }
  if (detailed.includes("GROCERIES")) return "groceries";
  if (detailed.includes("TAX_PAYMENT")) return "taxes";
  if (detailed.includes("DONATION")) return "giving";
  if (detailed.includes("EDUCATION")) return "education";
  if (
    detailed.includes("TV_AND_MOVIES") ||
    detailed.includes("MUSIC_AND_AUDIO") ||
    RX.subscriptions.test(text)
  ) {
    return "subscriptions";
  }

  switch (primary) {
    case "RENT_AND_UTILITIES":
      return RX.housing.test(text) ? "housing" : "utilities";
    case "HOUSING":
      return "housing";
    case "UTILITIES":
      return "utilities";
    case "LOAN_PAYMENTS":
      return RX.housing.test(text) ? "housing" : "debt_payments";
    case "FOOD_AND_DRINK":
      return RX.groceries.test(text) ? "groceries" : "dining";
    case "GROCERIES":
      return "groceries";
    case "DINING":
    case "RESTAURANTS":
      return "dining";
    case "TRANSPORTATION":
    case "TRANSPORT":
      return "transport";
    case "MEDICAL":
    case "HEALTHCARE":
    case "HEALTH":
    case "HEALTH_FITNESS":
      return "health";
    case "GENERAL_MERCHANDISE":
    case "SHOPPING":
      return "shopping";
    case "ENTERTAINMENT":
      return "entertainment";
    case "TRAVEL":
      return "travel";
    case "HOME_IMPROVEMENT":
      return "home";
    case "PERSONAL_CARE":
      return "personal_care";
    case "CHILDCARE":
      return "childcare";
    case "INSURANCE":
      return "insurance";
    case "SUBSCRIPTIONS":
      return "subscriptions";
    case "EDUCATION":
      return "education";
    case "GOVERNMENT_AND_NON_PROFIT":
      return "taxes";
    case "BANK_FEES":
      return "fees";
    default:
      return RX.housing.test(text)
        ? "housing"
        : RX.groceries.test(text)
          ? "groceries"
          : "other";
  }
}

export type FlowKind =
  /** Take-home pay (household) or revenue (business). */
  | "income"
  /** Spending (household) or a cost (business). Refunds are negative. */
  | "spending"
  /** Money the business paid the household: the business side. */
  | "owner_draw"
  /** Money moved between our own accounts, or otherwise not counted. */
  | "moved";

export interface Flow {
  tx: Transaction;
  day: string;
  accountId: string;
  scope: MoneyScope;
  kind: FlowKind;
  /** Positive number: dollars in for income, dollars out for spending. */
  value: number;
  /** Budget category id, for spending. */
  category: string;
  /** Income that came from the family business. */
  fromBusiness: boolean;
}

function looksLikeTransfer(tx: Transaction): boolean {
  const primary = (tx.category ?? "").toUpperCase();
  return (
    primary.startsWith("TRANSFER") ||
    primary === "LOAN_PAYMENTS" ||
    RX.transfer.test(`${tx.description ?? ""} ${tx.category ?? ""}`)
  );
}

function isTransferCategory(tx: Transaction): boolean {
  return (tx.category ?? "").toUpperCase().startsWith("TRANSFER");
}

function isIncomeCategory(tx: Transaction): boolean {
  const primary = (tx.category ?? "").toUpperCase();
  return primary === "INCOME" || RX.income.test(tx.description ?? "");
}

const PAIR_WINDOW_DAYS = 4;

/** How the same payee is recognised from one transaction to the next. */
export function payeeKeyOf(tx: Transaction): string {
  return (tx.merchantName || tx.description || "")
    .toLowerCase()
    .replace(/[0-9#*]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** A credit card: by what the bank says, or by name when added by hand. */
function isCard(account: PlanAccount): boolean {
  return (
    account.accountType === "credit" ||
    account.accountSubtype === "credit card" ||
    (!account.accountType && /\bcard\b/i.test(account.name))
  );
}

function daysApart(a: string, b: string): number {
  return Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
}

/**
 * Finds money that left one of our accounts and arrived in another: the
 * same amount, within a few days, where at least one side reads like a
 * transfer or payment. Returns each transaction's partner.
 */
export function pairTransfers(
  transactions: Transaction[],
): Map<string, Transaction> {
  const partner = new Map<string, Transaction>();
  const inflows = new Map<number, Transaction[]>();
  for (const tx of transactions) {
    if (tx.amount <= 0) continue;
    const cents = Math.round(tx.amount * 100);
    if (!inflows.has(cents)) inflows.set(cents, []);
    inflows.get(cents)!.push(tx);
  }

  const outflows = transactions
    .filter((t) => t.amount < 0)
    .sort((a, b) => (dayOf(a.date) < dayOf(b.date) ? -1 : 1));

  for (const out of outflows) {
    const candidates = inflows.get(Math.round(-out.amount * 100));
    if (!candidates) continue;
    let best: Transaction | null = null;
    let bestGap = Infinity;
    for (const candidate of candidates) {
      if (partner.has(candidate.id)) continue;
      if (candidate.accountId === out.accountId) continue;
      if (!looksLikeTransfer(out) && !looksLikeTransfer(candidate)) continue;
      const gap = daysApart(dayOf(out.date), dayOf(candidate.date));
      if (gap <= PAIR_WINDOW_DAYS && gap < bestGap) {
        best = candidate;
        bestGap = gap;
      }
    }
    if (best) {
      partner.set(out.id, best);
      partner.set(best.id, out);
    }
  }
  return partner;
}

/**
 * Classifies every transaction on a known account. `categoryByPayee` holds
 * the budget categories the family chose for a payee, which win over the
 * bank's.
 */
export function classifyTransactions(
  transactions: Transaction[],
  accounts: PlanAccount[],
  categoryByPayee: Record<string, string> = {},
): Flow[] {
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const known = transactions.filter((t) => accountById.has(t.accountId));
  const partner = pairTransfers(known);
  const flows: Flow[] = [];

  for (const tx of known) {
    const account = accountById.get(tx.accountId)!;
    const other = partner.get(tx.id);
    const otherAccount = other ? accountById.get(other.accountId) : undefined;
    const saved = categoryByPayee[payeeKeyOf(tx)];
    const chosen = CATEGORY_BY_ID.has(saved) ? saved : undefined;
    const base = {
      tx,
      day: dayOf(tx.date),
      accountId: account.id,
      scope: account.scope,
      category: "other",
      fromBusiness: false,
    };
    const moved = (): Flow => ({
      ...base,
      kind: "moved",
      value: Math.abs(tx.amount),
    });

    // --- Money moving between two of our own accounts ---
    if (otherAccount) {
      const out = tx.amount < 0;
      const from = out ? account : otherAccount;
      const to = out ? otherAccount : account;

      if (from.scope === "business" && to.scope === "household") {
        // The business paying the family: pay for the household, a draw
        // (not a cost) for the business.
        flows.push(
          out
            ? { ...base, kind: "owner_draw", value: -tx.amount }
            : { ...base, kind: "income", value: tx.amount, fromBusiness: true },
        );
        continue;
      }
      if (from.scope === to.scope && out && to.isDebt && !isCard(to)) {
        // A loan payment (mortgage, car, student): a real monthly bill.
        // Card payments are skipped: the card's purchases are the spending.
        const category = budgetCategoryFor(tx);
        flows.push({
          ...base,
          kind: "spending",
          value: -tx.amount,
          category:
            chosen ??
            (category === "housing" || to.accountSubtype === "mortgage"
              ? "housing"
              : "debt_payments"),
        });
        continue;
      }
      flows.push(moved());
      continue;
    }

    // --- Money in ---
    if (tx.amount > 0) {
      if (account.isDebt || isTransferCategory(tx)) {
        // A payment received on a card or loan, or a transfer from an
        // account we can't see: not income.
        flows.push(moved());
      } else if (account.scope === "business" || isIncomeCategory(tx)) {
        flows.push({ ...base, kind: "income", value: tx.amount });
      } else {
        // A refund: takes away from spending in its category.
        flows.push({
          ...base,
          kind: "spending",
          value: -tx.amount,
          category: chosen ?? budgetCategoryFor(tx),
        });
      }
      continue;
    }

    // --- Money out ---
    if (tx.amount < 0) {
      if (isTransferCategory(tx)) {
        flows.push(moved());
      } else {
        flows.push({
          ...base,
          kind: "spending",
          value: -tx.amount,
          category: chosen ?? budgetCategoryFor(tx),
        });
      }
    }
  }
  return flows;
}
