import { emptyMilestones, STATUS_LABEL, STATUS_ORDER } from "@/lib/goals";
import type { AnnualPlan } from "@/types/annualPlan";
import type { Area } from "@/types/area";
import type { Goal, GoalDraft } from "@/types/goal";

// The yearly planning session in words: which year is being planned, what
// last year's goals came to, and what is still open. Nothing here scores
// anything.

/**
 * The year a planning session on this day (YYYY-MM-DD) is about: from
 * November on it is next year, before that it is this one.
 */
export function planningYear(today: string): number {
  const year = Number(today.slice(0, 4));
  return Number(today.slice(5, 7)) >= 11 ? year + 1 : year;
}

/** Yearly planning is offered on Home from November through January. */
export function inSeason(today: string): boolean {
  const month = Number(today.slice(5, 7));
  return month >= 11 || month === 1;
}

/** The plan for a year, if it was marked done. */
export const planOf = (plans: AnnualPlan[], year: number) =>
  plans.find((p) => p.year === year) ?? null;

/** "5 goals: 2 done, 1 on track, 1 off track, 1 let go" */
export function lookBack(goals: Goal[]): string {
  if (goals.length === 0) return "No goals were set.";
  const parts = STATUS_ORDER.map((status) => ({
    status,
    count: goals.filter((g) => g.status === status).length,
  }))
    .filter((p) => p.count > 0)
    .sort((a, b) => Number(b.status === "done") - Number(a.status === "done"))
    .map((p) => `${p.count} ${STATUS_LABEL[p.status].toLowerCase()}`);
  const count = goals.length === 1 ? "1 goal" : `${goals.length} goals`;
  return `${count}: ${parts.join(", ")}`;
}

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Last year's goals that are still open (not done, not let go), each with
 * whether the new year already has a goal of the same name in that area.
 */
export function stillOpen(
  lastYear: Goal[],
  thisYear: Goal[],
): { goal: Goal; carried: boolean }[] {
  return lastYear
    .filter((g) => g.status === "on_track" || g.status === "off_track")
    .map((goal) => ({
      goal,
      carried: thisYear.some(
        (g) => g.area === goal.area && same(g.title, goal.title),
      ),
    }));
}

/** The same goal for a new year: a fresh start, with new steps to write. */
export function carriedDraft(goal: Goal, year: number): GoalDraft {
  return {
    year,
    area: goal.area,
    title: goal.title,
    ownerId: goal.ownerId,
    measure: goal.measure,
    status: "on_track",
    milestones: emptyMilestones(),
  };
}

/** Areas that lean on outside help, and whether a cover plan is written. */
export function leaningOnHelp(
  areas: Area[],
): { area: Area; covered: boolean }[] {
  return areas
    .filter((a) => a.helper.trim() !== "")
    .map((area) => ({
      area,
      covered: !!area.coverId || area.coverNote.trim() !== "",
    }));
}

/** "6 areas · 1 with no owner · 2 lean on help with no cover plan" */
export function areasLine(areas: Area[]): string {
  if (areas.length === 0) return "No areas yet.";
  const parts = [areas.length === 1 ? "1 area" : `${areas.length} areas`];
  const unowned = areas.filter((a) => !a.ownerId).length;
  if (unowned > 0) parts.push(`${unowned} with no owner`);
  const uncovered = leaningOnHelp(areas).filter((a) => !a.covered).length;
  if (uncovered > 0)
    parts.push(
      `${uncovered} ${uncovered === 1 ? "leans" : "lean"} on help with no cover plan`,
    );
  return parts.join(" · ");
}
