import type {
  Goal,
  GoalStatus,
  Milestone,
  Quarter,
  QuarterlyReview,
} from "@/types/goal";

// Goals in words. Nothing here scores a goal: a status is one of four plain
// words the family chooses, and a measure is its own sentence.

/** The family's goal areas, in the order they are shown. */
export const GOAL_AREAS = [
  "Money",
  "Health",
  "Relationship",
  "Family time",
  "Home and help",
  "Personal growth",
  "Family business",
];

export const STATUS_LABEL: Record<GoalStatus, string> = {
  on_track: "On track",
  off_track: "Off track",
  done: "Done",
  dropped: "Let go",
};

export const STATUS_ORDER: GoalStatus[] = [
  "on_track",
  "off_track",
  "done",
  "dropped",
];

const MONTHS = ["Jan to Mar", "Apr to Jun", "Jul to Sep", "Oct to Dec"];

/** "Jan to Mar" for quarter 1. */
export const quarterMonths = (quarter: number) => MONTHS[quarter - 1] ?? "";

/** "Q4 2026" */
export const quarterLabel = (q: Quarter) => `Q${q.quarter} ${q.year}`;

/** The quarter a day (YYYY-MM-DD) falls in. */
export function quarterOf(day: string): Quarter {
  const month = Number(day.slice(5, 7));
  return { year: Number(day.slice(0, 4)), quarter: Math.ceil(month / 3) };
}

/** The quarter a number of quarters later (or earlier, when negative). */
export function stepQuarter(q: Quarter, by: number): Quarter {
  const index = q.year * 4 + (q.quarter - 1) + by;
  return { year: Math.floor(index / 4), quarter: (index % 4) + 1 };
}

export const emptyMilestones = (): Milestone[] =>
  [1, 2, 3, 4].map(() => ({ text: "", done: false }));

/** A goal the family let go of is kept, but no longer worked on. */
export const isActive = (goal: Goal) => goal.status !== "dropped";

/**
 * Goals grouped by area, in the fixed area order. Only areas that have a
 * goal. Inside an area, goals that were let go come last.
 */
export function byArea(goals: Goal[]): { area: string; goals: Goal[] }[] {
  const known = GOAL_AREAS.filter((area) => goals.some((g) => g.area === area));
  const other = [...new Set(goals.map((g) => g.area))].filter(
    (area) => !GOAL_AREAS.includes(area),
  );
  return [...known, ...other].map((area) => {
    const inArea = goals.filter((g) => g.area === area);
    return {
      area,
      goals: [
        ...inArea.filter(isActive),
        ...inArea.filter((g) => !isActive(g)),
      ],
    };
  });
}

/** Goal areas with no goal that is still being worked on. */
export const areasWithout = (goals: Goal[]) =>
  GOAL_AREAS.filter(
    (area) => !goals.some((g) => g.area === area && isActive(g)),
  );

/** One line for Home: how many goals, and how many need a talk. */
export function summaryText(goals: Goal[]): string {
  const active = goals.filter(isActive);
  if (active.length === 0) return "None yet";
  const count = active.length === 1 ? "1 goal" : `${active.length} goals`;
  const off = active.filter((g) => g.status === "off_track").length;
  return off > 0 ? `${count} · ${off} off track` : count;
}

/** The review of a quarter, if it was done. */
export const reviewOf = (reviews: QuarterlyReview[], q: Quarter) =>
  reviews.find((r) => r.year === q.year && r.quarter === q.quarter) ?? null;
