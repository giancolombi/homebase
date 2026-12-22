// Saved planning data for the family money dashboard. Each record is stored
// as a "plan item" (see api/planning.ts) whose `data` has one of the shapes
// below, keyed by `kind`.

export type MoneyScope = "household" | "business";

export type AccountGroup =
  | "cash"
  | "hysa"
  | "brokerage"
  | "retirement"
  | "education"
  | "other"
  | "debt";

export type PlanItemKind =
  | "goal"
  | "budget"
  | "planned_cost"
  | "protection"
  | "account_meta"
  | "setting"
  | "snapshot";

export interface PlanItem<T = Record<string, unknown>> {
  id: string;
  kind: PlanItemKind;
  data: T;
  createdAt?: string;
  updatedAt?: string;
}

/** Per-account settings the bank can't tell us. */
export interface AccountMeta {
  accountId: string;
  scope?: MoneyScope;
  group?: AccountGroup;
  /** Yearly interest rate in percent, for debts. */
  apr?: number;
  /** Minimum monthly payment, for debts. */
  minPayment?: number;
}

/** A monthly budget for one spending category. */
export interface BudgetLine {
  category: string;
  monthlyAmount: number;
}

export type GoalKind =
  | "emergency_fund"
  | "retirement_match"
  | "debt_payoff"
  | "other";

export type GoalState = "active" | "done" | "archived";

export interface Goal {
  name: string;
  kind: GoalKind;
  targetAmount: number;
  /** YYYY-MM-DD */
  targetDate: string;
  linkedAccountId?: string;
  /** Used when no account is linked. */
  manualAmount?: number;
  owner?: string;
  state: GoalState;
  /** Amount and day when the goal was set, to judge progress since. */
  startAmount: number;
  startDate: string;
  /** Day the goal was marked done or archived. */
  closedAt?: string;
}

export type PlannedCostCategory =
  | "travel"
  | "home"
  | "car"
  | "medical"
  | "other";

export interface PlannedCost {
  label: string;
  category: PlannedCostCategory;
  amount: number;
  /** YYYY-MM */
  month: string;
  repeatsYearly: boolean;
}

export type ProtectionStatus = "done" | "needs_update" | "missing";

export interface ProtectionItem {
  /** Stable identity, e.g. "life:<memberId>" or "beneficiary:<accountId>". */
  key: string;
  status: ProtectionStatus;
  /** What we have, in our own words. */
  detail?: string;
  coverageAmount?: number;
  /** YYYY-MM-DD */
  lastReviewed?: string;
}

export interface PlanSettings {
  /** What the business should pay the household in a calendar year. */
  businessPayTarget?: number;
  /**
   * Bills spotted in last year's history that the family added to their own
   * costs or dismissed, so they are not suggested again. See `UpcomingCost.key`.
   */
  hiddenCosts?: string[];
  /**
   * "Worth a talk" lines the family has dismissed, each for one calendar
   * year. See `flagKey` in lib/planning/model.
   */
  hiddenFlags?: string[];
  /**
   * Budget categories the family chose for a payee, which win over what the
   * bank says. Keyed by payee: see `payeeKeyOf` in lib/planning/classify.
   */
  categoryByPayee?: Record<string, string>;
}

export interface YearSnapshot {
  year: number;
  /** ISO timestamp */
  takenAt: string;
  numbers: SnapshotNumbers;
}

/** Every headline number on the dashboard, frozen at year end. */
export interface SnapshotNumbers {
  netWorth: number;
  assets: number;
  debts: number;
  accounts: {
    name: string;
    group: string;
    scope: MoneyScope;
    balance: number;
  }[];
  emergencyFund: { quickCash: number; monthsCovered: number | null };
  year: {
    takeHome: number;
    spending: number;
    saved: number;
    savingsRate: number | null;
    netWorthChange: number | null;
    spendingByCategory: { category: string; actual: number; budget: number }[];
  };
  monthly: {
    takeHome: number;
    fixedBills: number;
    flexible: number;
    leftover: number;
  };
  goals: {
    name: string;
    targetAmount: number;
    amountNow: number;
    monthlyNeeded: number;
    status: string;
  }[];
  protection: { label: string; status: ProtectionStatus }[];
  business: {
    revenue: number;
    costs: number;
    profit: number;
    paidToHousehold: number;
    cashOnHand: number;
    payTarget: number | null;
  };
}
