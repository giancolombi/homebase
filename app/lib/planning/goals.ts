// Goal maths: how much each goal needs a month, whether it is on track,
// and what to fund first when the goals cost more than what's left over.

import type { Goal, GoalKind } from "@/types/planning";
import type { PlanAccount } from "./accounts";
import { monthsUntil } from "./dates";

export type Horizon = "short" | "medium" | "long";
export type GoalStatus = "on_track" | "at_risk" | "off_track" | "reached";

export const HORIZON_LABELS: Record<Horizon, string> = {
  short: "Short (under 1 year)",
  medium: "Medium (1 to 5 years)",
  long: "Long (5+ years)",
};

export const STATUS_LABELS: Record<GoalStatus, string> = {
  on_track: "On track",
  at_risk: "At risk",
  off_track: "Off track",
  reached: "Reached",
};

export const GOAL_KIND_LABELS: Record<GoalKind, string> = {
  emergency_fund: "Emergency fund",
  retirement_match: "Employer retirement match",
  debt_payoff: "Pay off high-interest debt",
  other: "Something else",
};

export interface GoalProgress {
  id: string;
  goal: Goal;
  amountNow: number;
  linkedAccountName: string | null;
  monthsLeft: number;
  /** (target − amount now) ÷ months left; 0 once reached. */
  monthlyNeeded: number;
  horizon: Horizon;
  status: GoalStatus;
  /** 0 to 1 */
  progress: number;
}

export function horizonFor(monthsLeft: number): Horizon {
  if (monthsLeft < 12) return "short";
  if (monthsLeft <= 60) return "medium";
  return "long";
}

const DAY_MS = 86_400_000;

export function goalProgress(
  id: string,
  goal: Goal,
  accounts: PlanAccount[],
  today: string,
): GoalProgress {
  const linked = goal.linkedAccountId
    ? accounts.find((a) => a.id === goal.linkedAccountId)
    : undefined;
  // A debt-payoff goal linked to a debt counts what has been paid off.
  const amountNow = linked
    ? linked.isDebt
      ? Math.max(goal.targetAmount - linked.balance, 0)
      : linked.balance
    : (goal.manualAmount ?? 0);

  const remaining = Math.max(goal.targetAmount - amountNow, 0);
  const monthsLeft = Math.max(monthsUntil(today, goal.targetDate), 0);
  const monthlyNeeded =
    remaining === 0 ? 0 : remaining / Math.max(monthsLeft, 1);

  let status: GoalStatus;
  if (remaining === 0) {
    status = "reached";
  } else if (goal.targetDate <= today) {
    status = "off_track";
  } else {
    // Where a steady saver would be by now, from the day the goal was set.
    const start = Date.parse(goal.startDate);
    const end = Date.parse(goal.targetDate);
    const now = Date.parse(today);
    const span = Math.max(end - start, DAY_MS);
    const elapsed = Math.min(Math.max(now - start, 0), span) / span;
    const expectedGain = (goal.targetAmount - goal.startAmount) * elapsed;
    const actualGain = amountNow - goal.startAmount;
    if (expectedGain <= 0) {
      status = "on_track";
    } else {
      const pace = actualGain / expectedGain;
      status =
        pace >= 0.95 ? "on_track" : pace >= 0.75 ? "at_risk" : "off_track";
    }
  }

  return {
    id,
    goal,
    amountNow,
    linkedAccountName: linked?.name ?? null,
    monthsLeft,
    monthlyNeeded,
    horizon: horizonFor(monthsLeft),
    status,
    progress:
      goal.targetAmount > 0
        ? Math.min(Math.max(amountNow / goal.targetAmount, 0), 1)
        : 0,
  };
}

/** Emergency fund, then employer match, then high-interest debt, then by horizon. */
function fundingRank(progress: GoalProgress): number {
  switch (progress.goal.kind) {
    case "emergency_fund":
      return 0;
    case "retirement_match":
      return 1;
    case "debt_payoff":
      return 2;
    default:
      return progress.horizon === "short"
        ? 3
        : progress.horizon === "medium"
          ? 4
          : 5;
  }
}

export interface FundingStep {
  id: string;
  name: string;
  needed: number;
  funded: number;
  /** "full", "part" or "none" */
  coverage: "full" | "part" | "none";
}

export interface FundingPlan {
  totalNeeded: number;
  leftover: number;
  /** totalNeeded − leftover when goals don't fit, else 0. */
  shortfall: number;
  fits: boolean;
  /** Suggested order, filled from the leftover until it runs out. */
  order: FundingStep[];
}

export function fundingPlan(
  goals: GoalProgress[],
  leftover: number,
): FundingPlan {
  const active = goals.filter(
    (g) => g.goal.state === "active" && g.monthlyNeeded > 0,
  );
  const totalNeeded = active.reduce((sum, g) => sum + g.monthlyNeeded, 0);
  let pot = Math.max(leftover, 0);
  const order = [...active]
    .sort(
      (a, b) =>
        fundingRank(a) - fundingRank(b) ||
        (a.goal.targetDate < b.goal.targetDate ? -1 : 1),
    )
    .map((g) => {
      const funded = Math.min(pot, g.monthlyNeeded);
      pot -= funded;
      return {
        id: g.id,
        name: g.goal.name,
        needed: g.monthlyNeeded,
        funded,
        coverage:
          funded >= g.monthlyNeeded - 0.005
            ? ("full" as const)
            : funded > 0
              ? ("part" as const)
              : ("none" as const),
      };
    });
  const shortfall = Math.max(totalNeeded - Math.max(leftover, 0), 0);
  return {
    totalNeeded,
    leftover,
    shortfall,
    fits: shortfall < 0.005,
    order,
  };
}
